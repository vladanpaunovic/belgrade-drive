import assert from 'node:assert/strict';
import { appendFile, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import WebSocket from 'ws';

const endpoint = process.env.CITY_URL ?? 'ws://127.0.0.1:8787/city-ws';
const metricsUrl = new URL('/metrics',endpoint.replace(/^ws/,'http')).href;
const browserUrl=process.env.GAME_URL??'http://127.0.0.1:5173/';
const seconds = Number(process.env.SOAK_SECONDS ?? 3600);
const target=100;
const reportPath=process.env.SOAK_REPORT??'/tmp/belgrade-city-soak.json';
const samplePath=reportPath.replace(/\.json$/, '')+'.jsonl';
const models=['yugo','fica','stojadin','florida'];
const usce=[-1743,115];
const manifest=JSON.parse(await readFile(new URL('../public/data/city/manifest.json',import.meta.url),'utf8'));
const locations=manifest.locations.filter(([name])=>!['Nikola Tesla Airport','Surčin'].includes(name));
const chromePath=process.env.CHROME_PATH;
const browserCount=chromePath?2:0;
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const meters=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const mean=values=>values.reduce((sum,value)=>sum+value,0)/(values.length||1);
const angleDelta=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
const rows=[];
const rtt=[];
const drift=[];
const failures=[];
let socketCloses=0,active=0,inputCount=0,phase='spread';
let browser;
const pages=[];
const humanMoves=[];
let lastTick=0;
const agents=Array.from({length:target-browserCount},(_,i)=>({
  index:i, model:models[i%models.length], name:`Soak ${i+1}`, seq:0, distance:0, joins:0, packets:0, lastAction:0,subscribedAt:0,
}));
const status=async()=> {
  const response=await fetch(metricsUrl,{headers:process.env.CITY_METRICS_TOKEN?{authorization:`Bearer ${process.env.CITY_METRICS_TOKEN}`}:{}});
  if (!response.ok) throw new Error(`Metrics endpoint returned ${response.status}`);
  return response.json();
};
const initial=await status();
if(initial.active!==0 || initial.reserved!==0) throw new Error('Use a dedicated empty test city.');
await writeFile(samplePath,'');

function stats(values) {
  if(!values.length)return {n:0};
  const sorted=[...values].sort((a,b)=>a-b);
  return {n:values.length,mean:+mean(values).toFixed(2),p50:+sorted[Math.floor((sorted.length-1)*.5)].toFixed(2),
    p95:+sorted[Math.floor((sorted.length-1)*.95)].toFixed(2),max:+sorted.at(-1).toFixed(2)};
}

async function capture() {
  const server=await status();
  const online=agents.filter(bot=>bot.online&&bot.own);
  const cells=new Set(online.map(bot=>`${Math.floor(bot.own.x/1536)},${Math.floor(bot.own.z/1536)}`));
  const near=online.filter(bot=>Math.hypot(bot.own.x-usce[0],bot.own.z-usce[1])<130);
  const browserTelemetry=[];
  for (const [index,page] of pages.entries()) {
    const sample=await page.evaluate(()=>{
      const { telemetry, own }=window.soakClient.multiplayer;
      return {frameMs:telemetry.frameMs,corrections:telemetry.corrections,rtt:telemetry.rtt,role:own?.role,reconnects:telemetry.reconnects};
    });
    browserTelemetry.push({
      movement:humanMoves[index], fps:sample.frameMs.length?+(1000/mean(sample.frameMs)).toFixed(2):null,frameMs:stats(sample.frameMs),
      correctionMeters:stats(sample.corrections),rttMs:stats(sample.rtt),role:sample.role,resumes:sample.reconnects,
    });
  }
  const row={
    time:new Date().toISOString(),phase,active:server.active, bots:online.length, tiles:cells.size, nearUsce:near.length,
    drivers:online.filter(bot=>bot.own.role==='driver').length,
    tick:server.tick, tickMs:server.tickMs,rssMb:server.rssMb, payloadSent:server.sent, payloadReceived:server.received,
    droppedSnapshots:server.droppedSnapshots, reconnects:server.reconnects,
    browserTelemetry,rttMs:stats(rtt),socketCloses,
  };
  rows.push(row);
  await appendFile(samplePath,JSON.stringify(row)+'\n');
  console.log(JSON.stringify(row));
  lastTick=server.tick;
}

function connect(bot,{crowd=false,resume=false}={}) {
  return new Promise((resolve,reject)=>{
    const ws=new WebSocket(endpoint);
    bot.ws=ws;
    let finished=false;
    const timer=setTimeout(()=>fail('join timeout'),12_000);
    const fail=reason=>{
      if(finished) return;
      finished=true;
      clearTimeout(timer);
      ws.close();
      reject(Error(`${bot.name} ${reason}`));
    };
    ws.on('open',()=>{
      const district=crowd?'Ušće':locations[(bot.index*11)%locations.length][0];
      ws.send(JSON.stringify(resume?{t:'hello',resume:bot.resume}:{t:'hello',name:bot.name,model:bot.model,district}));
    });
    ws.on('message',bytes=>{
      const message=JSON.parse(bytes);
      switch(message.t) {
        case 'welcome':
          bot.online=true;
          active++;
          bot.joins++;
          bot.resume=message.resume;
          bot.own=message.own;
          bot.seq=message.own.ack;
          bot.previous=undefined;
          bot.cars=[];
          finished=true;
          clearTimeout(timer);
          resolve();
          break;
        case 'state':
          if (bot.previous) {
            const amount=meters(message.own,bot.previous);
            if(amount<20) bot.distance+=amount;
          }
          bot.previous=bot.own=message.own;
          bot.cars=message.cars;
          bot.packets++;
          break;
        case 'position':bot.own=message.own;break;
        case 'pong':rtt.push(performance.now()-message.at);break;
        case 'error':if(!finished) fail(message.message);break;
      }
    });
    ws.on('close',()=>{
      if(ws===bot.ws && bot.online) {
        bot.online=false;
        active--;
        if(!ws.plannedClose) socketCloses++;
      }
      if(!finished)fail('closed before welcome');
    });
    ws.on('error',error=>{if(!finished) fail(error.message);});
  });
}

async function disconnect(bot,leave=false) {
  if(bot.ws?.readyState!==WebSocket.OPEN) return;
  const ws=bot.ws;
  ws.plannedClose=true;
  const closed=new Promise(resolve=>ws.once('close',resolve));
  if(leave) ws.send(JSON.stringify({t:'leave'}));
  else ws.terminate();
  await closed;
}

function drive(bot,clock) {
  const own=bot.own;
  if(!bot.online || !own || bot.ws.readyState!==WebSocket.OPEN) return;
  const send=message=>bot.ws.send(JSON.stringify(message));
  let throttle=0,steering=0,brake=0,dx=0,dz=0;
  const pulse=clock/1000+bot.index*7.31;
  const localCar=bot.cars?.find(car=>car[0]===own.owned);
  if(own.role==='driver') {
    const speed=own.drive[0];
    const target=phase==='spread'?4.6:2.3;
    throttle=speed<target?1:0;
    steering=Math.sin(pulse*.23)*(phase==='spread'?.47:.21);
    if(pulse%27>20 && Math.abs(speed)<1) throttle=-1;
    if(phase!=='spread' && Math.hypot(own.x-usce[0],own.z-usce[1])>50) {
      const yaw=Math.atan2(usce[0]-own.x,usce[1]-own.z);
      steering=Math.max(-1,Math.min(1,angleDelta(yaw,own.h)*1.3));
    }
  } else if(own.role==='foot') {
    let yaw=pulse*.19;
    if (phase!=='spread') yaw=Math.atan2(usce[0]-own.x,usce[1]-own.z)+Math.sin(pulse)*.25;
    if(bot.index%3===0 && localCar) {
      const [ ,x,z]=localCar;
      const gap=Math.hypot(x-own.x,z-own.z);
      if(gap<2.8 && clock-bot.lastAction>1600) {
        send({t:'seat',car:own.owned});
        bot.lastAction=clock;
      } else if(gap<19) yaw=Math.atan2(x-own.x,z-own.z);
    }
    dx=Math.sin(yaw);
    dz=Math.cos(yaw);
    brake=Number(bot.index%11===0);
  }
  send({t:'input',input:[++bot.seq,throttle,steering,brake,dx,dz]});
  inputCount++;
  if(clock-bot.subscribedAt>7000) {
    send({t:'ping',at:performance.now()});
    bot.subscribedAt=clock;
  }
}

async function openBrowser(index) {
  const page=await browser.newPage({viewport:{width:1056,height:675}});
  page.on('pageerror',error=>failures.push(`Browser ${index} ${error.message}`));
  await page.addInitScript(name=>{
    localStorage.setItem('belgrade-drive.player-profile',JSON.stringify({name,character:'miki'}));
  },`Browser ${index+1}`);
  await page.route(/\/src\/main\.js(?:\?|$)/,async route=>{
    const response=await route.fetch(), original=await response.text();
    const body=original.replace("  window.addEventListener('resize', resize);",
      "  window.soakClient={multiplayer,view}; window.addEventListener('resize', resize);");
    if(body===original) throw Error('Run the browser soak against the local Vite dev server.');
    await route.fulfill({response,body});
  });
  await page.goto(browserUrl);
  await page.locator('#loading').waitFor({state:'hidden',timeout:60_000});
  await page.waitForFunction(()=>window.soakClient?.multiplayer.ready,undefined,{timeout:25_000});
  return page;
}

async function joinBrowser(page,index) {
  await page.locator('#open-phone').click();
  await page.getByRole('button',{name:'Online',exact:true}).click();
  await page.locator('#mp-model').selectOption(index?'stojadin':'florida');
  await page.getByLabel('Starting neighbourhood').selectOption(index||phase!=='spread'?'Ušće':'Dorćol');
  await page.getByRole('button',{name:'Join shared Belgrade'}).click();
  await page.waitForFunction(()=>window.soakClient.multiplayer.ready,undefined,{timeout:25_000});
}

async function moveBrowser(page,index) {
  const before=await page.evaluate(()=>soakClient.multiplayer.own);
  const mode=before?.role;
  if(!mode)return;
  const movement=humanMoves[index]??={foot:0,driver:0};
  if(mode==='foot') {
    const a=await page.evaluate(()=>{
      const m=soakClient.multiplayer;
      const own=m.own;
      const car=m.markers.cars.get(own.owned)?.next;
      if(!car)return;
      const gap=Math.hypot(own.x-car[1],own.z-car[2]);
      if(gap<3.29)return {seat:true,own:own.owned};
      const yaw=Math.atan2(own.x-car[1],own.z-car[2]);
      soakClient.view.footYaw=soakClient.view.yaw=soakClient.view.followYaw=yaw;
      soakClient.view.orbit=0;
      return {gap,own:own.owned};
    });
    if(a?.seat) {
      await page.keyboard.press('KeyE');
      return;
    }
    await page.keyboard.down('KeyW');
    await pause(a?.gap?Math.min(1300,a.gap*390):500);
    await page.keyboard.up('KeyW');
  } else if(mode==='driver') {
    await page.keyboard.down('KeyW');
    await pause(850);
    await page.keyboard.up('KeyW');
    await page.keyboard.down('Space');
    await pause(800);
    await page.keyboard.up('Space');
  }
  const after=await page.evaluate(()=>soakClient.multiplayer.own);
  if(after?.role===mode && mode!=='passenger') movement[mode]+=meters(before,after);
}

let timer, began;
try {
  if(chromePath) {
    browser=await chromium.launch({executablePath:chromePath,args:['--enable-webgl','--disable-background-timer-throttling',
      '--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding',
      process.platform==='darwin'?'--use-angle=metal':'--use-angle=swiftshader']});
    for(let i=0;i<browserCount;i++)pages.push(await openBrowser(i));
  }
  for(let i=0;i<agents.length;i+=8) {
    await Promise.all(agents.slice(i,i+8).map(bot=>connect(bot)));
    await pause(110);
  }
  assert.equal((await status()).active,target);
  began=performance.now();
  let due=began;
  timer=setInterval(()=>{
    const now=performance.now();
    drift.push(Math.max(0,now-due));
    due=now+1000/30;
    for(const bot of agents)drive(bot,now);
  },1000/30);
  await capture();
  let crowded=false,resumed=false,nextLog=began+60_000,nextBrowser=began;
  while(performance.now()-began<seconds*1000) {
    const now=performance.now();
    if(!crowded && now-began>=seconds*1000*.32) {
      phase='converge';
      for(let i=0;i<agents.length;i+=7) {
        const group=agents.slice(i,i+7);
        await Promise.all(group.map(bot=>disconnect(bot,true)));
        await Promise.all(group.map(bot=>connect(bot,{crowd:true})));
      }
      for(const [i,page] of pages.entries()) {
        await page.locator('#open-phone').click();
        await page.getByRole('button',{name:'Online',exact:true}).click();
        await page.getByRole('button',{name:'Play solo',exact:true}).click();
        await joinBrowser(page,i);
      }
      assert.equal((await status()).active,target);
      crowded=true;
      phase='crowded';
      await capture();
    }
    if(!resumed && now-began>=seconds*1000*.70) {
      phase='reconnect';
      for(let i=0;i<agents.length;i+=14) {
        const group=agents.slice(i,i+14);
        await Promise.all(group.map(bot=>disconnect(bot)));
        await pause(120);
        await Promise.all(group.map(bot=>connect(bot,{resume:true})));
      }
      assert.equal((await status()).active,target);
      resumed=true;
      await capture();
    }
    if(now>=nextLog) {
      nextLog=now+60_000;
      await capture();
    }
    if(now>=nextBrowser) {
      nextBrowser=now+(now-began<50_000?4500:20_000);
      for (const [index,page] of pages.entries()) await moveBrowser(page,index);
    }
    await pause(200);
  }
  await capture();
  const final=await status();
  const elapsed=(performance.now()-began)/1000;
  const result={
    started:rows[0].time,ended:new Date().toISOString(),seconds:elapsed,peak:final.peak,agents:agents.length,browsers:pages.length,
    allActive:rows.every(row=>row.active===target),maxCrowd:Math.max(...rows.map(row=>row.nearUsce)),
    sockets:{unexpected:socketCloses,reconnects:final.reconnects}, samples:rows, serverSamples:final.samples,
    payload:{bytesSent:final.sent-initial.sent,bytesReceived:final.received-initial.received,
      meanOutboundMbps:(final.sent-initial.sent)*8/(elapsed*1e6),inputCount,droppedSnapshots:final.droppedSnapshots},
    moved:agents.filter(bot=>bot.distance>30).length,distanceKm:agents.reduce((sum,bot)=>sum+bot.distance,0)/1000,
    testSchedulerLateMs:stats(drift),rttMs:stats(rtt),lastTick,failures,humanMoves,
  };
  await writeFile(reportPath,JSON.stringify(result,null,2)+'\n');
  console.log(`Report ${reportPath}`);
  assert.deepEqual(failures,[]);
} finally {
  clearInterval(timer);
  await Promise.all(agents.map(bot=>disconnect(bot,true)));
  await browser?.close();
}

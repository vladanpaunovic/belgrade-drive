import { createServer } from 'node:http';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import { WebSocketServer } from 'ws';
import { createSharedCity, metricsAllowed } from './city.js';
import { createBulletin } from './bulletin.js';
import { flightMiddleware } from '../flights.js';
import { cityEventsMiddleware, cityEventsSnapshot } from '../city-events.js';
import { politicsMiddleware } from '../politics.js';
import { createTransitFeed, createTransitMiddleware } from '../transit.js';
import { createCityTransit } from './transit.js';
import { activeRoadworks } from '../../src/roadworks.js';

export function startCityServer({ env=process.env, clock=Date.now, bulletin=createBulletin({clock}), map, capacity,
  trafficEnabled, listen=true, socketPath='/city-ws' }={}) {
  const port = env.PORT===undefined ? 8787 : Number(env.PORT);
  const host = env.HOST || (env.NODE_ENV==='production' ? '0.0.0.0' : '127.0.0.1');
  const allowed = new Set((env.CITY_ORIGINS || 'http://127.0.0.1:5173,http://localhost:5173,http://127.0.0.1:4173,http://localhost:4173').split(',')
    .map(value=>value.trim()).filter(Boolean));
  const feed = createTransitFeed(env);
  const transit = createCityTransit(feed);
  const city = createSharedCity({ clock,map,capacity,trafficEnabled,transit });
  const feeds=[flightMiddleware,cityEventsMiddleware,politicsMiddleware,createTransitMiddleware(env,feed)];
  const http = createServer(async (req,res)=>{
    const path=req.url?.split('?')[0];
    res.setHeader('Content-Type','application/json');
    res.setHeader('Cache-Control','no-store');
    if (path==='/health') return res.end(JSON.stringify({ status:'ok', capacity:city.capacity }));
    if (path==='/metrics' && metricsAllowed(req,env.CITY_METRICS_TOKEN,host==='127.0.0.1')) {
      return res.end(JSON.stringify(city.stats()));
    }
    if (path==='/api/weather-bulletin' && req.method==='GET') {
      return res.end(JSON.stringify(await bulletin.refresh()));
    }
    const next=(i=0)=>{
      if (i===feeds.length) return res.writeHead(404).end(JSON.stringify({error:'Not found'}));
      Promise.resolve(feeds[i](req,res,()=>next(i+1))).catch(()=>{
        if (!res.headersSent) res.writeHead(503);
        if (!res.writableEnded) res.end(JSON.stringify({error:'Source unavailable'}));
      });
    };
    next();
  });
  const wss = new WebSocketServer({noServer:true,maxPayload:2048,perMessageDeflate:false});
  async function refreshRoadworks() {
    const { events } = await cityEventsSnapshot();
    city.setRoadworks(activeRoadworks(events, clock()));
  }
  http.on('upgrade',(req,socket,head)=>{
    if (req.url?.split('?')[0]!==socketPath || (req.headers.origin ? !allowed.has(req.headers.origin) : host!=='127.0.0.1') ||
        wss.clients.size>=city.capacity+20) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    wss.handleUpgrade(req,socket,head,ws=>wss.emit('connection',ws));
  });
  let renewing = false, lastRenewal = -Infinity;
  async function keepAwake() {
    if (!env.CITY_LEASE_URL || !wss.clients.size || renewing || clock()-lastRenewal<45_000) return;
    renewing = true;
    try {
      const result = await fetch(env.CITY_LEASE_URL,{ method:'POST', signal:AbortSignal.timeout(10_000),
        headers:{ 'X-City-Session':env.CITY_SESSION, Authorization:'Bearer '+env.CITY_LEASE_KEY } });
      if (!result.ok) throw new Error('HTTP '+result.status);
      lastRenewal = clock();
    } catch (error) {
      console.warn('City lease renewal failed',error.message);
    } finally { renewing = false; }
  }
  wss.on('connection',ws=>{
    void keepAwake();
    if(trafficEnabled!==false && wss.clients.size===1) void refreshRoadworks();
    let windowStart=Date.now();
    let messages=0;
    const hello=setTimeout(()=>{if(!ws.player) ws.close(4000,'Join timed out');},30_000);
    ws.alive=true;
    ws.on('pong',()=>{ws.alive=true;});
    ws.on('message',(bytes,binary)=>{
      if (binary) return;
      const now=Date.now();
      if (now-windowStart>=1000) {
        windowStart=now;
        messages=0;
      }
      if (++messages>120) return ws.close(4008,'Too many messages');
      city.receive(ws,bytes);
    });
    ws.on('error',()=>ws.terminate());
    ws.on('close',()=>{clearTimeout(hello);city.close(ws);});
  });
  const heartbeat=setInterval(()=>{
    void keepAwake();
    if(trafficEnabled!==false && wss.clients.size) void refreshRoadworks();
    for (const ws of wss.clients) {
      if (!ws.alive) ws.terminate();
      else { ws.alive=false;ws.ping(); }
    }
  },20_000);
  const dt=1000/30;
  let next=performance.now()+dt;
  const simulation=setInterval(()=>{
    const now=performance.now();
    if (now>=next && wss.clients.size) void feed.poll();
    let steps=0;
    while(now>=next && steps++<4) {
      city.tick();
      next+=dt;
    }
    if (now-next>4*dt) next=now+dt;
  },8);
  const listening=listen ? new Promise((resolve,reject)=>{
    http.once('error',reject);
    http.listen(port,host,()=>resolve(http.address()));
  }) : undefined;
  function stop() {
    clearInterval(simulation);
    clearInterval(heartbeat);
    for (const ws of wss.clients) ws.close(1012,'City restarting');
    return new Promise(resolve=>http.close(resolve));
  }
  return {city,http,listening,stop};
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const server=startCityServer();
  try {
    const address=await server.listening;
    console.log(`Belgrade city on http://${address.address}:${address.port}`);
    process.on('SIGTERM',server.stop);
    process.on('SIGINT',server.stop);
  } catch(error) {
    console.error(error.message);
    await server.stop();
    process.exitCode=1;
  }
}

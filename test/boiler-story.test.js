import test from 'node:test';
import assert from 'node:assert/strict';
import { boilerGuide, newBoiler, stepBoiler, validBoiler, walkBoiler, forecourt, platform, zikaPoint } from '../src/boiler-campaign.js';
import { sharedBoiler } from '../server/multiplayer/boiler.js';
import { createCityCollision } from '../server/multiplayer/map.js';

const foot=([x,z])=>({x,z,driving:false});
test('both departures persist, and every stop and the entire escort walk are reachable on the city map',()=>{
  const map=createCityCollision(), s=newBoiler(), parked=foot(forecourt);
  for (const step of ['hire','pot','shoes','chair','lena','tickets','sit','arm']) {
    assert.equal(s.step,step);
    const p=foot(boilerGuide(s,parked).point);
    assert.equal(map.collide(p.x,p.z,.38),undefined);
    assert.equal(stepBoiler(s,{...p,driving:true},parked),undefined);
    assert(stepBoiler(s,p,parked));
  }
  const late=structuredClone(s);
  assert.equal(walkBoiler(late,89,null),'missed');
  assert.equal(stepBoiler(late,foot(platform),parked),undefined);
  assert(validBoiler(JSON.parse(JSON.stringify(late))));
  assert.equal(stepBoiler(s,foot(platform),parked,true),'held');
  assert.equal(stepBoiler(s,foot(platform),parked,true),undefined);
  while(s.walked<1) {
    const p=foot(zikaPoint(s));
    assert.equal(map.collide(p.x,p.z,.42),undefined);
    walkBoiler(s,.25,p);
  }
  assert.equal(stepBoiler(s,foot(platform),parked,true),undefined);
  assert.equal(stepBoiler(s,foot(platform),parked),'caught');
  assert(validBoiler(JSON.parse(JSON.stringify(s))));
});

test('crew shares each checkpoint once, can hold the coach, and pauses the escort through a disconnect',()=>{
  let now=100;
  const a={id:1,ws:{},car:8},b={id:2,ws:{},car:8};
  const car={id:8,driver:1,passenger:2,dynamics:{speed:0},...foot(forecourt)};
  const campaign=sharedBoiler({clock:()=>now,send(){},fail:(_,m)=>assert.fail(m),busy:()=>false,
    players:new Map([[1,a],[2,b]]),vehicles:new Map([[8,car]])});
  campaign.start(a);
  a.car=b.car=0;
  for (const step of ['hire','pot','shoes','chair','lena','tickets','sit','arm']) {
    now+=20000;
    const p=step==='arm'?a:b;
    Object.assign(p,foot(boilerGuide(campaign.snapshot(p),car).point));
    campaign.act(p,step);
    campaign.act(p,step);
    assert.notEqual(campaign.snapshot(a).step,step);
  }
  now+=1500;Object.assign(b,foot(platform));campaign.act(b,'escort');
  assert.equal(campaign.snapshot(a).held,true);
  b.ws=null;
  for(let i=0;i<100;i++){now+=250;campaign.tick();}
  assert.equal(campaign.snapshot(a).seconds,108);
  b.ws={};
  while(campaign.snapshot(a).walked<1) {
    Object.assign(a,foot(zikaPoint(campaign.snapshot(a))));
    now+=250;campaign.tick();
  }
  campaign.act(a,'escort');
  assert.equal(campaign.snapshot(b).outcome,'caught');
});

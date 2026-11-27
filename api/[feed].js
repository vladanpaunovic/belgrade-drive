import { flightMiddleware } from '../server/flights.js';
import { cityEventsMiddleware } from '../server/city-events.js';
import { politicsMiddleware } from '../server/politics.js';
import { createBulletin } from '../server/multiplayer/bulletin.js';

const handlers={
  flights:flightMiddleware,
  'city-events':cityEventsMiddleware,
  politics:politicsMiddleware,
};
const feeds=new Set([...Object.keys(handlers),'transit','weather-bulletin']);
const bulletin=createBulletin();

export default async function handler(request,response) {
  if (request.method!=='GET') return response.status(405).setHeader('Allow','GET').end();
  const feed=new URL(request.url,'https://localhost').pathname.split('/').filter(Boolean).at(-1);
  if (!feeds.has(feed)) return response.status(404).json({error:'Unknown feed'});
  response.setHeader('Cache-Control','no-store');
  const origin=process.env.CITY_FEED_ORIGIN;
  try {
    if (origin) {
      const upstream=new URL(`/api/${feed}`,origin);
      if (upstream.protocol!=='https:') throw new Error('HTTPS city origin required');
      const result=await fetch(upstream,{signal:AbortSignal.timeout(8000),redirect:'error'});
      if (!result.ok) return response.status(result.status).json({error:'City feed unavailable'});
      return response.status(200).json(await result.json());
    }
    if (feed==='transit') return response.status(200).json({state:'unconfigured',observedAt:null,vehicles:[],nextRefreshAt:Date.now()+60_000});
    if (feed==='weather-bulletin') return response.status(200).json(await bulletin.refresh());
    return await handlers[feed](request,response,()=>response.status(404).json({error:'Unknown feed'}));
  } catch {
    if (!response.headersSent) return response.status(503).json({error:'City feed unavailable'});
    if (!response.writableEnded) response.end();
  }
}

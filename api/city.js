import { Sandbox } from '@vercel/sandbox';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

const name = 'belgrade-city';
const port = 8787;
const lease = 180_000;
let waking;

async function healthy(url) {
  try {
    const res = await fetch(url + '/health', {signal:AbortSignal.timeout(2000)});
    return res.ok && (await res.json()).status === 'ok';
  } catch { return false; }
}

async function wake() {
  const sandbox = await Sandbox.getOrCreate({
    name, resume:true, region:'fra1', image:'vercel/sandbox/node:24', resources:{vcpus:1},
    ports:[port], timeout:lease, keepLastSnapshots:{count:1,deleteEvicted:true},
  });
  const session = sandbox.currentSession();
  const url = session.domain(port);
  if (!await healthy(url)) {
    const origin = 'https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL;
    const revision = process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_DEPLOYMENT_ID;
    const script = await readFile(new URL('../server/multiplayer/sandbox-start.sh',import.meta.url),'utf8');
    // Competing cold starts all target this VM. Only the lock holder boots and runs the city.
    await session.runCommand({cmd:'flock',args:['-n','/tmp/belgrade-city.lock','bash','-o','pipefail','-c',script],
      cwd:session.cwd,detached:true,env:{
        HOST:'0.0.0.0', PORT:String(port), CITY_REVISION:revision,
        CITY_BUNDLE:origin + '/city-server-' + revision + '.tgz',
        CITY_ORIGINS:[origin,process.env.CITY_ORIGINS,...[process.env.VERCEL_URL,process.env.VERCEL_BRANCH_URL]
          .filter(Boolean).map(domain=>'https://'+domain)].filter(Boolean).join(','),
        CITY_LEASE_URL:origin + '/api/city', CITY_SESSION:session.sessionId, CITY_LEASE_KEY:randomBytes(32).toString('hex'),
        TRANSIT_VEHICLE_POSITIONS_URL:process.env.TRANSIT_VEHICLE_POSITIONS_URL || '',
        TRANSIT_API_TOKEN:process.env.TRANSIT_API_TOKEN || '',
      }});
    const deadline = Date.now()+85_000;
    while (!await healthy(url)) {
      if (Date.now()>deadline) throw new Error('City did not become ready');
      await delay(650);
    }
  }
  return url.replace(/^https:/,'wss:') + '/city-ws';
}

async function renew(req,res) {
  const key = req.headers.authorization?.match(/^Bearer ([0-9a-f]{64})$/)?.[1];
  if (!key) return res.status(403).end();
  // Never wake a sleeping city from a late heartbeat, or extend its successor.
  const sandbox = await Sandbox.get({name,resume:false});
  const session = sandbox.currentSession();
  if (session.status !== 'running' || session.sessionId !== req.headers['x-city-session']) return res.status(409).end();
  const stored = await session.readFileToBuffer({path:'/tmp/belgrade-lease'});
  if (stored?.length !== key.length || !timingSafeEqual(stored,Buffer.from(key))) return res.status(403).end();
  const remaining = sandbox.expiresAt.getTime()-Date.now();
  if (remaining < lease-30_000) await session.extendTimeout(lease-remaining);
  return res.status(204).end();
}

export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  if (process.env.VERCEL_ENV !== 'production') return res.status(404).end();
  if (req.method !== 'POST') return res.setHeader('Allow','POST').status(405).end();
  try {
    if (req.headers['x-city-session']) return await renew(req,res);
    if (req.headers['sec-fetch-site'] === 'cross-site') return res.status(403).end();
    waking ??= wake().finally(()=>{waking=undefined;});
    return res.status(200).json({url:await waking});
  } catch (error) {
    console.error('Shared city unavailable',error.message);
    return res.setHeader('Retry-After','2').status(503).json({error:'The city is waking up.'});
  }
}

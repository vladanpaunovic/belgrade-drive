import { createServer } from 'node:http';
import { startCityServer } from '../server/multiplayer/index.js';

const domains = [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL];
const origins = [process.env.CITY_ORIGINS, ...domains.filter(Boolean).map(domain => `https://${domain}`)];
const env = { ...process.env, CITY_ORIGINS: origins.filter(Boolean).join(','), HOST: '0.0.0.0' };
const http = process.env.VERCEL_ENV === 'production'
  ? createServer((_,res)=>res.writeHead(410).end('Reload to enter the shared city.'))
  : startCityServer({ env, listen: false, socketPath: '/api/ws' }).http;

export default http;

import { startCityServer } from '../server/multiplayer/index.js';

const domains = [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL];
const origins = [process.env.CITY_ORIGINS, ...domains.filter(Boolean).map(domain => `https://${domain}`)];
const env = { ...process.env, CITY_ORIGINS: origins.filter(Boolean).join(','), HOST: '0.0.0.0' };
const { http } = startCityServer({ env, listen: false, socketPath: '/api/ws' });

export default http;

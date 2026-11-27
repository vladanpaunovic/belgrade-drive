import { defineConfig, loadEnv } from 'vite';
import { flightMiddleware } from './server/flights.js';
import { cityEventsMiddleware } from './server/city-events.js';
import { politicsMiddleware } from './server/politics.js';
import { createTransitMiddleware } from './server/transit.js';

export default defineConfig(({ mode }) => {
  const transit = createTransitMiddleware(loadEnv(mode, process.cwd(), 'TRANSIT_'));

  function useCityFeeds(server) {
    server.middlewares.use(flightMiddleware);
    server.middlewares.use(cityEventsMiddleware);
    server.middlewares.use(politicsMiddleware);
    server.middlewares.use(transit);
  }

  const wsProxy = {
    '/city-ws': { target: 'ws://127.0.0.1:8787', ws: true },
    '/api/weather-bulletin': { target: 'http://127.0.0.1:8787' },
  };
  return {
    server: { proxy: wsProxy },
    preview: { proxy: { ...wsProxy, '/api/ws': { ...wsProxy['/city-ws'], rewrite: () => '/city-ws' } } },
    plugins: [{
      name: 'belgrade-live-feeds',
      configureServer: useCityFeeds,
      configurePreviewServer: useCityFeeds,
    }],
  };
});

import { defineConfig } from 'vite';
import { flightMiddleware } from './server/flights.js';
import { cityEventsMiddleware } from './server/city-events.js';
import { politicsMiddleware } from './server/politics.js';

export default defineConfig(() => {

  function useCityFeeds(server) {
    server.middlewares.use(flightMiddleware);
    server.middlewares.use(cityEventsMiddleware);
    server.middlewares.use(politicsMiddleware);
  }

  const wsProxy = {
    '/city-ws': { target: 'ws://127.0.0.1:8787', ws: true },
    '/api/transit': { target: 'http://127.0.0.1:8787' },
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

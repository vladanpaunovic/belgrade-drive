import sites from './landmark-sites.json';
import { createRouteFinder } from './navigation-route.js';
import { createAddressSearch } from './navigation-search.js';

const data = new Map();

function load(kind, initialize) {
  if (!data.has(kind)) {
    const pending = (async () => {
      const url = `${import.meta.env.BASE_URL}data/city/navigation-${kind}.json.gz`;
      const response = await fetch(url);
      if (!response.ok || !response.body) throw new Error('Could not load the offline navigation data.');
      // Browsers decode HTTP Content-Encoding before exposing the body. Static hosts can also serve the gzip file as-is.
      if (response.headers.get('content-encoding') === 'gzip') return initialize(await response.json());
      const decoded = response.body.pipeThrough(new DecompressionStream('gzip'));
      return initialize(await new Response(decoded).json());
    })().catch(() => {
      data.delete(kind);
      throw new Error('Could not load the offline navigation data. Try searching or starting the route again.');
    });
    data.set(kind, pending);
  }
  return data.get(kind);
}

self.addEventListener('message', async ({ data: { id, kind, query, origin, destination, locations, roadworks } }) => {
  try {
    const value = kind === 'search'
      ? (await load('search', dataset => createAddressSearch(dataset, sites, locations)))(query, origin)
      : (await load('roads', createRouteFinder))(origin, destination, roadworks);
    self.postMessage({ id, value });
  } catch (error) {
    self.postMessage({ id, error: error.message });
  }
});

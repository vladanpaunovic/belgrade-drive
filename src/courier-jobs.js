import { kinoteka, kolarac } from './neighborhood-sites.js';
import { stops } from './route.js';

export const courierJobs = [
  {
    title: 'Last-minute print run', place: { ...kolarac, point: [-97.8, -200.9] }, amount: 750,
    parcel: 'posters', detail: 'Bring the evening posters to Kolarac so they can advertise the programme.',
    road: [...stops[0].path, ...stops[1].path.slice(1, 4)],
  },
  {
    title: 'Cinema delivery', place: { ...kinoteka, point: [-158.1, -249.4] }, amount: 1050,
    parcel: 'programmes', detail: 'Get programmes to Kinoteka so cinema visitors know what’s showing.',
    road: [...stops[0].path, ...stops[1].path.slice(1, 10)],
  },
];

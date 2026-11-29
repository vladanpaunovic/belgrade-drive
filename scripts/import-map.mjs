import { readFile, writeFile } from 'node:fs/promises';

const source = 'https://api.openstreetmap.org/api/0.6/map.json?bbox=20.4485,44.8134,20.4645,44.8244';
const response = process.argv[2] ? null : await fetch(source);
if (response && !response.ok) throw new Error(`OSM download failed: ${response.status}`);
const { elements } = response ? await response.json() : JSON.parse(await readFile(process.argv[2], 'utf8'));
const nodes = new Map(elements.filter(({ type }) => type === 'node').map(node => [node.id, node]));
const bounds = [-650, 440, -665, 327]; // west, east, north, south in local meters
const roadWidths = {
  primary: 12, secondary: 10, tertiary: 8.4, secondary_link: 5, tertiary_link: 5,
  residential: 6.6, unclassified: 6.5, living_street: 5.5, service: 4,
  pedestrian: 6, footway: 1.75, path: 1.6, cycleway: 2, steps: 2,
};
const landmarks = new Map([[23067279, 'museum'], [39701812, 'theatre'], [38572587, 'rectorate']]);
const rectorate = elements.find(({ type, id }) => type === 'relation' && id === 8889430)?.tags;

const point = node => [
  Math.round((node.lon - 20.458) * 78830 * 10) / 10,
  Math.round((44.8175 - node.lat) * 111130 * 10) / 10,
];
const comesIntoView = ([x, z]) =>
  x >= bounds[0] - 84 && x <= bounds[1] + 84 && z >= bounds[2] - 82 && z <= bounds[3] + 82;
const name = tags => tags['name:sr-Latn'] || tags['name:en'] || tags.name || '';
const heightFor = ({ id, tags }) => {
  const height = Number.parseFloat(tags.height);
  const levels = Number.parseFloat(tags['building:levels']);
  if (height > 0) return Math.min(height, 75);
  if (levels > 0) return Math.min(3.05 * levels + 1.8, 60);
  if (['garage', 'garages', 'shed', 'roof', 'kiosk', 'service'].includes(tags.building)) return 3.8;
  return 9 + (id % 13);
};

const roads = [];
const buildings = [];
const greens = [];
const plazas = [];
const fortWalls = [];
const fortGates = new Set([967197275, 967005983, 967400259, 967197274]);
const gateWalks = new Set([575269306, 925255912, 1377702214]);
let monument;
for (const way of elements.filter(({ type, tags, id }) => type === 'way' && (tags || id === 38572587))) {
  const { id } = way;
  const tags = way.tags ?? rectorate ?? {};
  const wayNodes = way.nodes.map(node => nodes.get(node));
  if (wayNodes.some(node => !node)) continue;
  const points = wayNodes.map(point);
  if (!points.some(comesIntoView)) continue;
  const closed = way.nodes[0] === way.nodes.at(-1) && points.length >= 4;
  if (closed && id === 392952280) monument = points.slice(0, -1);
  if ((tags.historic === 'citywalls' || tags.barrier === 'city_wall') && points.some(([x, z]) => x < -300 && z < -400)) {
    fortWalls.push({ points, high: tags.layer === '2', retaining: tags.barrier === 'retaining_wall' });
  }
  if (closed && (tags.leisure === 'park' || tags.leisure === 'garden' || tags.landuse === 'grass')) {
    greens.push(points.slice(0, -1));
  }
  const plazaType = tags['area:highway'] || (tags.area === 'yes' && tags.highway);
  if (closed && ['pedestrian', 'footway'].includes(plazaType)) {
    plazas.push(points.slice(0, -1));
  }
  if (roadWidths[tags.highway] && tags.area !== 'yes' && !tags.tunnel) {
    const lanes = Number(tags.lanes);
    const fortWalk = gateWalks.has(id) || (tags.highway === 'service' && points.every(([x, z]) => x < -288 && z <= -387));
    const width = fortWalk ? Math.max(3.45, roadWidths[tags.highway])
      : lanes > 2 ? Math.max(roadWidths[tags.highway], 2.8 * lanes) : roadWidths[tags.highway];
    const surface = ['footway', 'pedestrian', 'cycleway', 'path', 'steps'].includes(tags.highway) || fortWalk ? 'paving' : 'asphalt';
    if (tags.oneway === '-1') points.reverse();
    roads.push({
      points, width, surface, name: name(tags), fortWalk: fortWalk || undefined,
      concrete: surface === 'asphalt' ? ({concrete:1,'concrete:plates':2,'concrete:lanes':3})[tags.surface] : undefined,
      lanes: Number.isInteger(lanes) && lanes >= 1 && lanes <= 10 ? lanes : undefined,
      oneWay: tags.oneway === 'yes' || tags.oneway === '-1' || undefined,
      marked: (lanes >= 2 && tags.lane_markings !== 'no') || undefined,
      noParking: tags['parking:both'] === 'no' || undefined,
      trolley: tags.trolley_wire === 'yes' || undefined,
    });
  }
  if (closed && tags.building && tags.building !== 'no' && tags.barrier !== 'city_wall' && !tags.location?.includes('underground')) {
    const roof = tags['roof:shape'];
    const year = Number.parseInt(tags.start_date, 10);
    buildings.push({
      points: points.slice(0, -1), height: heightFor({ id, tags }), id, landmark: landmarks.get(id),
      roof, modern: year >= 1935 || tags.building === 'office' || undefined,
      fortGate: fortGates.has(id) || undefined,
    });
  }
}

const trees = elements.filter(node => node.type === 'node' && node.tags?.natural === 'tree')
  .map(point).filter(comesIntoView);
const crossings = elements.filter(node => node.type === 'node' && node.tags?.highway === 'crossing'
  && !['unmarked', 'no'].includes(node.tags.crossing)).map(point).filter(comesIntoView);

const fountainNode = nodes.get(1635872618);
// Set the scan back from the curb of the reconstructed Dobračina carriageway.
const fountain = fountainNode && point(fountainNode).map((value, axis) => value + [1.2, 1.1][axis]);
const map = { bounds, roads, buildings, greens, plazas, trees, crossings, monument, fountain, fortWalls };
if (roads.length < 100 || buildings.length < 100) throw new Error('Incomplete neighborhood extract');
await writeFile(new URL('../public/data/stari-grad.json', import.meta.url), JSON.stringify(map));
console.log(`Imported ${roads.length} streets and paths, ${buildings.length} footprints and ${trees.length} trees.`);

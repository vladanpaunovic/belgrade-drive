import { addressKey } from './navigation-search.js';
import { roadworkBlocker } from './roadworks.js';

const cellSize = 96;
const meters = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const cellKey = (x, z) => `${x},${z}`;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function projectRoad(point, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const t = clamp(((point[0] - a[0]) * dx + (point[1] - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  const foot = [a[0] + dx * t, a[1] + dz * t];
  return { t, point: foot, gap: meters(foot, point) };
}

class RouteQueue {
  items = [];
  push(item) {
    const queue = this.items;
    let index = queue.length;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (queue[parent].priority <= item.priority) break;
      queue[index] = queue[parent];
      index = parent;
    }
    queue[index] = item;
  }
  pop() {
    const queue = this.items;
    const item = queue[0];
    const tail = queue.pop();
    if (!queue.length) return item;
    let index = 0;
    while (index * 2 + 1 < queue.length) {
      let child = index * 2 + 1;
      if (child + 1 < queue.length && queue[child + 1].priority < queue[child].priority) child++;
      if (queue[child].priority >= tail.priority) break;
      queue[index] = queue[child];
      index = child;
    }
    queue[index] = tail;
    return item;
  }
}

export function createRouteFinder({ names, nodes, ways, turns = [] }) {
  const capacity = ways.reduce((count, [, direction, , points]) => count + (points.length - 1) * (direction ? 1 : 2), 0);
  const first = new Int32Array(nodes.length).fill(-1);
  const next = new Int32Array(capacity);
  const destinations = new Int32Array(capacity);
  const roads = new Int32Array(capacity);
  const closed = new Uint8Array(capacity);
  const costs = new Float32Array(capacity);
  let edgeCount = 0;
  const grid = new Map();
  const turnRules = new Map();
  const normalized = names.map(addressKey);
  for (const [node, before, after, only] of turns) {
    if (!turnRules.has(node)) turnRules.set(node, []);
    turnRules.get(node).push({ before, after, only });
  }
  function connect(a, b, way, cost) {
    const edge = edgeCount++;
    destinations[edge] = b;
    roads[edge] = way;
    costs[edge] = cost;
    next[edge] = first[a];
    first[a] = edge;
  }
  for (const [way, [, direction, weight, points]] of ways.entries()) {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      const [ax, az] = nodes[a], [bx, bz] = nodes[b];
      const length = meters(nodes[a], nodes[b]);
      const cost = Math.max(.05, length) * weight / 100;
      if (direction !== -1) connect(a, b, way, cost);
      if (direction !== 1) connect(b, a, way, cost);
      if (length < .08) continue;
      for (let x = Math.floor(Math.min(ax, bx) / cellSize); x <= Math.floor(Math.max(ax, bx) / cellSize); x++) {
        for (let z = Math.floor(Math.min(az, bz) / cellSize); z <= Math.floor(Math.max(az, bz) / cellSize); z++) {
          const key = cellKey(x, z);
          if (!grid.has(key)) grid.set(key, new Set());
          grid.get(key).add(way);
        }
      }
    }
  }

  function snap(place, from, blocked) {
    const point = [place.x, place.z];
    const street = addressKey(place.street ?? '');
    const radius = from ? 100 : 330;
    const candidates = new Set();
    for (let x = Math.floor((place.x - radius) / cellSize); x <= Math.floor((place.x + radius) / cellSize); x++) {
      for (let z = Math.floor((place.z - radius) / cellSize); z <= Math.floor((place.z + radius) / cellSize); z++) {
        for (const way of grid.get(cellKey(x, z)) ?? []) candidates.add(way);
      }
    }
    const possible = [];
    for (const way of candidates) {
      const [name, direction, weight, points] = ways[way];
      const mismatch = Boolean(street && normalized[name] !== street);
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i];
        const length = meters(nodes[a], nodes[b]);
        if (length < .08 || blocked(normalized[name], nodes[a], nodes[b])) continue;
        const projected = projectRoad(point, nodes[a], nodes[b]);
        if (projected.gap > radius) continue;
        const heading = Math.atan2(nodes[b][0] - nodes[a][0], nodes[b][1] - nodes[a][1]);
        possible.push({ ...projected, segment: { a, b, direction, way, cost: length * weight / 100, heading },
          rank: projected.gap + (mismatch ? 45 : 0) });
      }
    }
    possible.sort((a, b) => a.rank - b.rank);
    return possible.filter(item => item.rank <= possible[0].rank + (from ? 5 : 24)).slice(0, 8);
  }

  function turnAllowed(node, from, to, reverse) {
    return (turnRules.get(node) ?? []).every(rule => {
      if (rule.before !== from) return true;
      // A same-way restriction refers to a reversal, rather than continuing along that way.
      const matched = rule.after === to && (rule.before !== to || reverse);
      return rule.only ? matched : !matched;
    });
  }

  let previous;
  let blocked = roadworkBlocker([]);
  return function findRoute(origin, destination, roadworks = []) {
    const signature = JSON.stringify(roadworks);
    if (signature !== previous) {
      previous = signature;
      blocked = roadworkBlocker(roadworks);
      closed.fill(0);
    }
    const starts = snap(origin, true, blocked), finishes = snap(destination, false, blocked);
    if (!starts.length) throw new Error('Get the Yugo closer to a mapped street.');
    if (!finishes.length) throw new Error('No drivable street near this destination.');
    const goal = [destination.x, destination.z];
    const goals = new Map();
    for (const finish of finishes) {
      const { a, b, direction, cost } = finish.segment;
      for (const [node, portion] of [[a, finish.t], [b, 1 - finish.t]]) {
        if ((node === a && direction === -1) || (node === b && direction === 1)) continue;
        if (!goals.has(node)) goals.set(node, []);
        goals.get(node).push({ finish, node, penalty: cost * portion + finish.rank * 3, section: portion });
      }
    }
    const queue = new RouteQueue();
    const cheapest = new Map();
    const stride = ways.length + 1;
    let solution;
    let best = Infinity;
    function offer(node, way, before, start, cost) {
      const junction = turnRules.has(node);
      const key = junction ? `${node * stride + way + 1}/${before?.node ?? -1}` : node;
      if (cost >= (cheapest.get(key) ?? Infinity)) return;
      cheapest.set(key, cost);
      queue.push({ node, way, before, start, cost, key, priority: cost + meters(nodes[node], goal) });
    }
    function headingCost(segment, forward) {
      if (origin.heading === undefined) return 0;
      const difference = segment.heading + (forward ? 0 : Math.PI) - origin.heading;
      return 16 * (1 - Math.cos(difference));
    }
    for (const start of starts) {
      const { a, b, direction, cost, way } = start.segment;
      const penalty = start.gap * 5;
      if (direction !== -1) offer(b, way, null, start, cost * (1 - start.t) + penalty + headingCost(start.segment, true));
      if (direction !== 1) offer(a, way, null, start, cost * start.t + penalty + headingCost(start.segment, false));
      for (const finish of finishes) {
        if (finish.segment.way !== way || finish.segment.a !== a || finish.segment.b !== b) continue;
        const delta = finish.t - start.t;
        if (delta * direction < 0) continue;
        const total = cost * Math.abs(delta) + penalty + finish.rank * 3 + headingCost(start.segment, delta >= 0);
        if (total < best) {
          best = total;
          solution = { start, finish };
        }
      }
    }
    while (queue.items.length) {
      const current = queue.pop();
      if (current.priority >= best) break;
      if (current.cost !== cheapest.get(current.key)) continue;
      const { node, way } = current;
      const priorNode = current.before?.node ?? (node === current.start.segment.a ? current.start.segment.b : current.start.segment.a);
      for (const { finish, penalty, section } of goals.get(node) ?? []) {
        const tail = finish.segment;
        const far = node === tail.a ? tail.b : tail.a;
        if (section > .001 && !turnAllowed(node, way, tail.way, far === priorNode)) continue;
        const total = current.cost + penalty;
        if (total < best) {
          best = total;
          solution = { current, finish, start: current.start };
        }
      }
      for (let edge = first[node]; edge >= 0; edge = next[edge]) {
        const to = destinations[edge], nextWay = roads[edge];
        if (roadworks.length) {
          closed[edge] ||= blocked(normalized[ways[nextWay][0]], nodes[node], nodes[to]) ? 2 : 1;
          if (closed[edge] === 2) continue;
        }
        if (turnRules.has(node) && !turnAllowed(node, way, nextWay, to === priorNode)) continue;
        offer(to, nextWay, current, current.start, current.cost + costs[edge]);
      }
    }
    if (!solution) throw new Error('No connected driving route to this destination.');
    const { start, finish, current } = solution;
    const chain = [];
    for (let record = current; record; record = record.before) chain.push(record);
    chain.reverse();
    const path = [start.point], streets = [];
    function append(point, way) {
      if (meters(path.at(-1), point) < .05) return;
      path.push(point);
      streets.push(names[ways[way][0]]);
    }
    for (const record of chain) append(nodes[record.node], record.way);
    append(finish.point, finish.segment.way);
    return { path, streets, approach: finish.point };
  };
}

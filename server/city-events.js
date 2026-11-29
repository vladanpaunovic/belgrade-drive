import { parse } from 'parse5';
import { belgradeTime, latitude, longitude } from '../src/city-time.js';
import { eventEnded } from '../src/event-window.js';
import { eventPlaces } from '../src/event-places.js';
import { addressKey } from '../src/navigation-search.js';

const trafficUrl = 'https://www.bgprevoz.rs/linije/aktuelne-izmene';
const cultureUrl = 'https://www.kcb.org.rs/aktuelno/';
const refreshMs = 5 * 60_000;
const cacheMs = 20 * 60_000;

const corridors = [
  [/банатск/u, 'banatska'],
  [/јурија гагарина/u, 'gagarina'],
  [/булевар краља александра и смедеревски пут|пиранделов/u, 'pirandelova'],
  [/сурчинск/u, 'surcinska'],
  [/војвођанск/u, 'vojvodjanska'],
  [/теодора херцла/u, 'hercla'],
  [/краљице марије/u, 'marije'],
  [/карађорђев/u, 'karadjordjeva'],
  [/земунски пут/u, 'zemunski'],
  [/устаничк/u, 'ustanicka'],
];
const galleries = new Map([
  ['galerija-artget', 'artget'],
  ['galerija-podroom', 'podroom'],
  ['likovna-galerija', 'gallery'],
]);

function descendants(node, match) {
  const found = [];
  function visit(element) {
    if (match(element)) found.push(element);
    for (const child of element.childNodes ?? []) visit(child);
  }
  visit(node);
  return found;
}

const attr = (node, name) => node?.attrs?.find(item => item.name === name)?.value ?? '';
const hasClass = (node, value) => attr(node, 'class').split(/\s+/).includes(value);
const words = node => node ? descendants(node, item => item.nodeName === '#text')
  .map(item => item.value).join('').replace(/\s+/g, ' ').trim() : '';
const pad = n => String(n).padStart(2, '0');

function dateKey(year, month, day) {
  if (year < 2000 || month < 1 || month > 12 || day < 1 || day > 31) return;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCDate() === day) return `${year}${pad(month)}${pad(day)}`;
}

function approvedLink(href, source, path) {
  try {
    const url = new URL(href, source);
    if (url.origin === new URL(source).origin && path.test(url.pathname)) return url.origin + url.pathname;
  } catch { /* The listing has no valid publication link. */ }
}

export function parseTransitNotices(html) {
  const document = parse(html);
  const rows = descendants(document, node => node.tagName === 'tr' && hasClass(node, 'aktuelne_izmene'));
  if (!rows.length) throw new Error('Transit listing layout changed');
  const details = new Map();
  for (const script of descendants(document, node => node.tagName === 'script')) {
    const payload = script.childNodes[0]?.value?.match(/let izmene\s*=\s*(\[.*?\]);/s);
    if (!payload) continue;
    try {
      for (const notice of JSON.parse(payload[1])) details.set(notice.id, notice);
    } catch { /* The notice table still works if the map payload changes. */ }
  }
  return rows.flatMap(row => {
    const [titleCell, , dates] = row.childNodes.filter(node => node.tagName === 'td');
    const title = words(titleCell);
    const place = corridors.find(([match]) => match.test(title.toLowerCase()))?.[1];
    const range = words(dates).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s*[-–]\s*(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (!place || !range) return [];
    const [, d1, m1, y1, d2, m2, y2] = range.map(Number);
    const start = dateKey(y1, m1, d1);
    const end = dateKey(y2, m2, d2);
    const links = descendants(row, node => node.tagName === 'a');
    const url = links.map(node => approvedLink(attr(node, 'href'), trafficUrl, /^\/linije\/aktuelne-izmene\/\d+$/)).find(Boolean);
    if (!start || !end || end < start || !url) return [];
    const lines = [...new Set(links.filter(node => attr(node, 'href').includes('/red-voznje/'))
      .map(words).filter(line => /^[\p{L}\d-]{1,8}$/u.test(line)))];
    const id = Number(url.split('/').at(-1));
    const roadwork = parseRoadwork(details.get(id), eventPlaces[place].road, start, end);
    return [{ id: 'traffic-' + id, kind: 'traffic', title: title.slice(0, 230), place, start, end, url, lines,
      ...(roadwork && { roadwork }) }];
  });
}

function parseRoadwork(notice, street, start, end) {
  if (notice?.tip_izmene_id !== 1 || !notice.zona_radova || typeof notice.tekst !== 'string') return;
  const body = words(parse(notice.tekst)).toLowerCase();
  if (/фаз[аеуи]|једн(а|е|ој) трак|наизменичн/.test(body)) return;
  const section = body.match(/радови се изводе[^.]*?у улици (.+?),?\s+на делу од[^.]+/);
  if (!section || addressKey(section[1]) !== addressKey(street) ||
      !/предметна деоница(?: \([^)]*\))? (?:ће бити|бити) затворена за саобраћај/.test(body)) return;
  const dates = body.match(/у периоду од (\d{1,2})\.\s*(?:(\d{1,2})\.\s*(?:(\d{4})\.\s*(?:године\s*)?)?)?до\s*(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})\./);
  if (!dates) return;
  const [, day, month, year, lastDay, lastMonth, lastYear] = dates;
  const from = dateKey(+(year ?? start.slice(0, 4)), +(month ?? lastMonth), +day);
  const until = dateKey(+lastYear, +lastMonth, +lastDay);
  if (!from || !until || from > end || until < start || until < from) return;
  try {
    const { coordinates } = JSON.parse(notice.zona_radova);
    if (!Array.isArray(coordinates) || coordinates.length < 2 || coordinates.length > 100 ||
        !coordinates.every(({ lat, lng }) => Math.abs(lat - latitude) < .2 && Math.abs(lng - longitude) < .25 &&
          Number.isFinite(lat) && Number.isFinite(lng))) return;
    const path = coordinates.map(({ lat, lng }) => [Math.round((lng - longitude) * 78830), Math.round((latitude - lat) * 111130)]);
    if (path.every(([x, z]) => x === path[0][0] && z === path[0][1])) return;
    return { street, path, start: from > start ? from : start, end: until < end ? until : end };
  } catch { /* An invalid work zone cannot close a road. */ }
}

export function parseCulturalListings(html) {
  const document = parse(html);
  const sections = descendants(document, node => node.tagName === 'section' &&
    descendants(node, child => hasClass(child, 'event-table') || hasClass(child, 'film-table')).length > 0);
  if (!sections.length) throw new Error('Cultural programme layout changed');
  const events = new Map();
  for (const section of sections) {
    const cinema = /repertoar dvorane/i.test(words(descendants(section, node => node.tagName === 'h3')[0]));
    for (const item of descendants(section, node => node.tagName === 'li')) {
      const article = item.childNodes.find(node => node.tagName === 'a');
      const url = approvedLink(attr(article, 'href'), cultureUrl, /^\/\d{4}\/\d{2}\/[\p{L}\d%_-]+\/$/u);
      if (!url || events.has(url)) continue;
      const title = words(descendants(item, node => node.tagName === 'h4')[0]);
      const venue = descendants(item, node => node.tagName === 'a').map(node => attr(node, 'href')
        .match(/\/premises_cat\/([^/]+)\/$/)?.[1]).map(slug => galleries.get(slug)).find(Boolean);
      const place = venue ?? (cinema ? 'cinema' : undefined);
      if (!title || !place) continue;
      const dates = words(descendants(item, node => hasClass(node, 'date'))[0])
        .match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})\.?\s*(?:[-–]\s*(\d{1,2})\.(\d{1,2})\.?(\d{4})?\.?)?$/);
      if (!dates) continue;
      const [, d1, m1, year, d2, m2, y2] = dates.map(Number);
      const start = dateKey(year, m1, d1);
      const end = d2 ? dateKey(y2 || year + Number(m2 < m1), m2, d2) : start;
      if (!start || !end || end < start) continue;
      const time = words(descendants(item, node => hasClass(node, 'time'))[0]);
      events.set(url, {
        id: 'culture-' + url.split('/').at(-2), kind: 'culture', title: title.slice(0, 160),
        place, start, end, url, time: /^(?:[01]\d|2[0-3]):[0-5]\d(?:[-–](?:[01]\d|2[0-3]):[0-5]\d)?$/.test(time) && time !== '00:00' ? time : '',
      });
    }
  }
  return [...events.values()];
}

const sources = {
  traffic: { url: trafficUrl, read: parseTransitNotices },
  culture: { url: cultureUrl, read: parseCulturalListings },
};
const snapshots = {};
let nextRefreshAt = 0;
let pending;

async function refreshSource(kind, { url, read }) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(6500) });
    if (!response.ok) throw new Error(`Source returned ${response.status}`);
    const events = read(await response.text());
    snapshots[kind] = { checkedAt: Date.now(), failed: false, events };
  } catch {
    if (snapshots[kind]) snapshots[kind].failed = true;
  }
}

export function currentCityEvents(events, now = Date.now()) {
  const clock = belgradeTime(now);
  const { date } = clock;
  const weekAhead = belgradeTime(now + 7 * 86400000).date;
  return events.filter(event => !eventEnded(event, clock) && event.start <= weekAhead)
    .sort((a, b) => Number(a.start > date) - Number(b.start > date) || a.end.localeCompare(b.end))
    .map(event => ({ ...event, playable: event.start <= date }));
}

export async function cityEventsSnapshot() {
  if (!pending && Date.now() >= nextRefreshAt) {
    nextRefreshAt = Date.now() + refreshMs;
    pending = Promise.all(Object.entries(sources).map(([kind, source]) => refreshSource(kind, source)))
      .finally(() => { pending = undefined; });
  }
  if (pending) await pending;
  const now = Date.now();
  const statuses = {};
  const events = [];
  for (const kind of Object.keys(sources)) {
    const snapshot = snapshots[kind];
    const recent = snapshot && now - snapshot.checkedAt <= cacheMs;
    statuses[kind] = !recent ? 'offline' : snapshot.failed ? 'cached' : 'live';
    if (recent) events.push(...currentCityEvents(snapshot.events, now).slice(0, 12));
  }
  return { events, statuses, nextRefreshAt };
}

export async function cityEventsMiddleware(request, response, next) {
  if (request.url?.split('?')[0] !== '/api/city-events') return next();
  if (request.method !== 'GET') {
    response.writeHead(405, { Allow: 'GET' }).end();
    return;
  }
  const snapshot = await cityEventsSnapshot();
  response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(snapshot));
}

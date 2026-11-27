import { belgradeTime } from './city-time.js';
import { eventPlaces } from './event-places.js';
import { eventEnded } from './event-window.js';
import { ui } from './hud.js';

const refreshMs = 5 * 60_000;
const completionKey = 'belgrade-drive.city-events';
const sourceNames = { traffic: 'Belgrade Public Transport Secretariat', culture: 'Cultural Centre of Belgrade' };
const actionNames = { traffic: 'Check diversion', culture: 'Deliver programmes' };
const instructions = {
  traffic: 'Check whether drivers can get around the closure. Slow down at the first checkpoint, then stop at the second to report the route to dispatch.',
  culture: 'Help visitors see what’s on. Take the box of programmes from your car to the volunteer outside the venue.',
};
const dateLabel = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const prettyDate = key => dateLabel.format(new Date(Date.UTC(+key.slice(0, 4), +key.slice(4, 6) - 1, +key.slice(6, 8))));

function readCompleted() {
  try {
    const values = JSON.parse(localStorage.getItem(completionKey));
    if (Array.isArray(values)) return new Set(values.filter(value => typeof value === 'string').slice(-80));
  } catch { /* Session progress still works. */ }
  return new Set();
}

export function setupCityEvents(startEvent, payoff) {
  const dialog = ui['city-events'];
  const list = ui['event-list'];
  const status = ui['event-feed-status'];
  const detail = ui['event-info'];
  const start = ui['event-start'];
  const close = ui['close-events'];
  const complete = readCompleted();
  const tabs = { traffic: ui['event-traffic'], culture: ui['event-culture'] };
  let kind = 'traffic';
  let events = [];
  let statuses = {};
  let selected;
  let next = 0;
  let pending = false;
  let busy = false;
  let active = [];
  let traffic = [];

  function updateMarkers() {
    const clock = belgradeTime(Date.now());
    const placed = new Map();
    traffic = [];
    for (const event of events) {
      if (event.start > clock.date || eventEnded(event, clock)) continue;
      const { point, name } = eventPlaces[event.place];
      if (event.kind === 'traffic') traffic.push({ ...event, point, road: eventPlaces[event.place].road });
      const key = point.join(',');
      if (!placed.has(key)) placed.set(key, { id: event.id, kind: event.kind, point, name });
    }
    active = [...placed.values()];
  }

  function render() {
    if (!dialog.open || busy) return;
    const clock = belgradeTime(Date.now());
    const { date } = clock;
    const current = events.filter(event => event.kind === kind && !eventEnded(event, clock));
    selected = current.find(event => event.id === selected?.id) ?? current[0];
    list.replaceChildren();
    for (const event of current) {
      const place = eventPlaces[event.place];
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'event-entry';
      button.setAttribute('aria-pressed', String(event === selected));
      const headline = document.createElement('span');
      headline.textContent = kind === 'culture' ? event.title : place.name;
      const time = document.createElement('small');
      time.textContent = event.start > date ? prettyDate(event.start) : event.end === date ? 'Today' : `Through ${prettyDate(event.end)}`;
      if (complete.has(event.id)) time.textContent += ' · Completed';
      button.append(headline, time);
      button.addEventListener('click', () => {
        selected = event;
        ui['event-error'].textContent = '';
        render();
        list.children[current.indexOf(event)]?.focus({ preventScroll: true });
      });
      list.append(button);
    }
    for (const [category, button] of Object.entries(tabs)) button.setAttribute('aria-pressed', String(category === kind));
    status.textContent = ({
      live: current.length ? sourceNames[kind] : 'No jobs from this source right now. Try the other tab.',
      cached: 'Showing the last available listings. Check the source for changes.',
      offline: 'This source is offline. You can still find deliveries in Wallet.',
    })[statuses[kind]] ?? 'Finding jobs near current events…';
    detail.hidden = !selected;
    if (!selected) return;
    const ready = selected.start <= date;
    ui['event-place'].textContent = eventPlaces[selected.place].name;
    ui['event-title'].textContent = selected.title;
    ui['event-title'].lang = kind === 'culture' ? 'sr-Latn' : 'sr-Cyrl';
    const range = selected.start === selected.end
      ? prettyDate(selected.start)
      : `${prettyDate(selected.start)}–${prettyDate(selected.end)}`;
    const details = [range, selected.time, selected.lines?.length ? `Lines ${selected.lines.slice(0, 8).join(', ')}` : ''].filter(Boolean);
    ui['event-dates'].textContent = details.join(' · ');
    ui['event-source'].href = selected.url;
    ui['event-source'].textContent = kind === 'traffic' ? 'Official notice' : 'Official programme';
    ui['event-instruction'].textContent = `${instructions[kind]} ${payoff(selected)}`;
    start.disabled = !ready;
    start.textContent = !ready ? `Available ${prettyDate(selected.start)}`
      : complete.has(selected.id) ? 'Replay job' : actionNames[kind];
  }

  async function refresh() {
    if (pending || Date.now() < next) return;
    pending = true;
    next = Date.now() + refreshMs;
    try {
      const response = await fetch('/api/city-events', { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
      if (!response.ok) throw new Error('City events unavailable');
      const data = await response.json();
      events = data.events.filter(event => Object.hasOwn(eventPlaces, event.place));
      statuses = data.statuses;
      next = Math.max(Date.now() + 1000, data.nextRefreshAt || next);
    } catch {
      events = [];
      statuses = { traffic: 'offline', culture: 'offline' };
      next = Date.now() + 60_000;
    } finally {
      pending = false;
      updateMarkers();
      render();
    }
  }

  ui['open-events'].addEventListener('click', () => {
    ui['event-error'].textContent = '';
    dialog.showModal();
    render();
    void refresh();
  });
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
  for (const [category, button] of Object.entries(tabs)) {
    button.addEventListener('click', () => {
      kind = category;
      ui['event-error'].textContent = '';
      render();
    });
  }
  start.addEventListener('click', async () => {
    const clock = belgradeTime(Date.now());
    if (!selected || busy || selected.start > clock.date || eventEnded(selected, clock)) {
      render();
      return;
    }
    busy = true;
    const buttons = [close, ...Object.values(tabs), start, ...list.children];
    buttons.forEach(button => { button.disabled = true; });
    ui['event-error'].textContent = `Heading to ${eventPlaces[selected.place].name}…`;
    try {
      await startEvent(selected, eventPlaces[selected.place]);
      dialog.close();
      ui.world.focus({ preventScroll: true });
    } catch (error) {
      ui['event-error'].textContent = error.message;
    } finally {
      busy = false;
      buttons.forEach(button => { button.disabled = false; });
      render();
    }
  });
  window.setInterval(() => {
    if (!document.hidden) {
      updateMarkers();
      if (selected && eventEnded(selected, belgradeTime(Date.now()))) render();
      void refresh();
    }
  }, 30_000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void refresh(); });
  void refresh();

  return {
    get open() { return dialog.open; },
    get markers() { return active; },
    get traffic() { return traffic; },
    record(id) {
      complete.add(id);
      try { localStorage.setItem(completionKey, JSON.stringify([...complete].slice(-80))); } catch { /* Keep session progress. */ }
    },
  };
}

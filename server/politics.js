import { parseFragment } from 'parse5';

const feed = 'https://www.rts.rs/vesti/politika/rss.html';
const refreshMs = 10 * 60_000;
const maxAge = 3 * 24 * 60 * 60_000;
let nextRefreshAt = 0;
let headlines = [];
let pending;

const latin = Object.fromEntries(Array.from('абвгдђежзијклљмнњопрстћуфхцчџш')
  .map((letter, i) => [letter, 'a b v g d đ e ž z i j k l lj m n nj o p r s t ć u f h c č dž š'.split(' ')[i]]));

function latinHeadline(text) {
  return text.replace(/[а-шђћјљњџ]/giu, letter => {
    const lower = letter.toLowerCase();
    const result = latin[lower] ?? letter;
    return letter === lower ? result : result[0].toUpperCase() + result.slice(1);
  });
}

export function readPoliticalFeed(xml) {
  const rows = new Map();
  const text = xml.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, value) =>
    value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'));
  for (const [, item] of text.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const link = item.match(/<link>\s*https?:\/\/www\.rts\.rs(\/vesti\/politika\/\d+\/[\w%-]+\.html)\s*<\/link>/)?.[1];
    const published = Date.parse(item.match(/<pubDate>([^<]+)<\/pubDate>/)?.[1]);
    const raw = item.match(/<title>([^<]+)<\/title>/)?.[1];
    if (!link || !Number.isFinite(published) || !raw) continue;
    const title = latinHeadline(parseFragment(raw).childNodes.map(node => node.value ?? '').join(''))
      .replace(/\s+/g, ' ').trim();
    if (!title || title.length > 160) continue;
    const tag = /\bizbor|\bglasanj|\bbiračk|\brokovnik/iu.test(title) ? 'elections'
      : /skupštin|poslani|narodni parlament/iu.test(title) ? 'assembly' : 'politics';
    const url = new URL(link, feed).href;
    rows.set(url, { title, tag, url, published });
  }
  return [...rows.values()].sort((a, b) => b.published - a.published);
}

export function recentPolitics(items, now) {
  return items.filter(item => item.published <= now && now - item.published <= maxAge).slice(0, 12);
}

export async function politicsMiddleware(request, response, next) {
  if (request.url?.split('?')[0] !== '/api/politics') return next();
  if (request.method !== 'GET') {
    response.writeHead(405, { Allow: 'GET' }).end();
    return;
  }
  if (!pending && Date.now() >= nextRefreshAt) {
    nextRefreshAt = Date.now() + refreshMs;
    pending = fetch(feed, { signal: AbortSignal.timeout(6500) }).then(async upstream => {
      if (!upstream.ok) return;
      const fresh = readPoliticalFeed(await upstream.text());
      if (fresh.length) headlines = fresh;
    }).catch(() => { /* Previously fetched articles still expire by publication date. */ })
      .finally(() => { pending = undefined; });
  }
  if (pending) await pending;
  response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify({ headlines: recentPolitics(headlines, Date.now()) }));
}

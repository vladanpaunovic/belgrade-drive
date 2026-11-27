import assert from 'node:assert/strict';
import test from 'node:test';
import { readPoliticalFeed, recentPolitics } from '../server/politics.js';

const sample = (id, title, date, host = 'www.rts.rs') => `<item>
  <title>${title}</title>
  <link>http://${host}/vesti/politika/${id}/vest.html</link>
  <description><![CDATA[<title>Ignored</title>]]></description>
  <pubDate>${date}</pubDate>
</item>`;

test('politics feed preserves Serbian diacritics and links only to the source', () => {
  const now = 'Fri, 27 Nov 2026 11:00:00 +0100';
  const items = readPoliticalFeed(sample(1, 'Ђорђе &amp; Љиљана о изборима', now) +
    sample(2, 'Nepoznati izvor', now, 'example.com') + sample(1, 'Ђорђе &amp; Љиљана о изборима', now));
  assert.deepEqual(items, [{
    title: 'Đorđe & Ljiljana o izborima',
    tag: 'elections',
    url: 'https://www.rts.rs/vesti/politika/1/vest.html',
    published: Date.parse(now),
  }]);
});

test('politics selection drops expired and future coverage', () => {
  const now = Date.parse('2026-11-27T12:00:00+01:00');
  const old = { published: now - 4 * 86400000 };
  const timely = { published: now - 30 * 60_000 };
  const future = { published: now + 1000 };
  assert.deepEqual(recentPolitics([future, timely, old], now), [timely]);
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createRemarkReactions, getPlayerRemark, playerRemarks, remarkSpeakers } from '../src/player-remarks.js';

test('the three speakers have attributed recordings for every published remark', () => {
  assert.equal(new Set(Object.values(remarkSpeakers)).size, 3);
  const credits = readFileSync(new URL('../public/data/CREDITS.txt', import.meta.url), 'utf8');
  for (const [character, lines] of Object.entries(playerRemarks)) {
    for (const index of lines.keys()) {
      const { clip } = getPlayerRemark(character, index);
      const file = new URL(`../public/audio/voices/${clip}.mp3`, import.meta.url);
      assert.ok(readFileSync(file).length > 1000);
      assert.ok(credits.includes(`${clip.split('/').at(-1)} | ${remarkSpeakers[character]}`));
    }
  }
});

test('reacts to the current encounter, leaves room for dialogue, and skips stale or repeated cues', () => {
  const lines = playerRemarks.student;
  const reactions = createRemarkReactions(lines);
  const heard = [];
  const say = index => { heard.push(lines[index].topic); return true; };
  reactions.update(['unknown', 'works', 'street'], 0, say);
  reactions.update(['fight'], 2000, say);
  reactions.update(['works', 'cafe'], 17000, say);
  reactions.update(['cafe'], 220000, say);
  reactions.update([], 221000, say);
  reactions.update(['cafe'], 222000, say);
  assert.deepEqual(heard, ['works', 'cafe', 'cafe']);
});

test('returning to a common encounter plays a different recording for each character', () => {
  for (const [character, lines] of Object.entries(playerRemarks)) {
    for (const topic of ['cafe', 'works', 'fight', 'transit']) {
      const reactions = createRemarkReactions(lines, () => 0);
      const clips = [];
      const say = index => { clips.push(getPlayerRemark(character, index).clip); return true; };
      reactions.update([topic], 0, say);
      reactions.update([], 30000, say);
      reactions.update([topic], 181000, say);
      assert.equal(new Set(clips).size, 2, `${character} / ${topic}`);
    }
  }
});

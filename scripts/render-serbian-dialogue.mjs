import { execFile as execute } from 'node:child_process';
import { copyFile, mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { satireCases } from '../src/satire-cases.js';
import { boilerClip, boilerLines } from '../src/boiler-lines.js';
import { courierClip, courierScenes } from '../src/courier-lines.js';
import { disputeClip, disputeLines } from '../src/dispute-lines.js';
import { mikiDebriefs, mikiOpeners, mikiPoliticalReplies, mikiStoryClip, mikiStoryCoffee, studentChapter } from '../src/miki-story.js';
import { neighborhoodClip, neighborhoodLines } from '../src/neighborhood-lines.js';
import { characterClip, characterLines, characterSceneClip, playerLineFor, studentSceneVariants, voiceClipFor } from '../src/player-dialogue.js';
import { getPlayerRemark, playerRemarks } from '../src/player-remarks.js';
import { mikiLines, neighborLines, satireClip, streetClip, wrongCopy } from '../src/voice-lines.js';

const [python, modelPath, ...prefixes] = process.argv.slice(2);
if (!python || !modelPath) {
  throw new Error('Usage: node scripts/render-serbian-dialogue.mjs <python> <model-directory> [clip-prefix ...]');
}
const execFile = promisify(execute);
const output = fileURLToPath(new URL('../public/audio/voices/', import.meta.url));
const durationFile = new URL('../src/voice-durations.json', import.meta.url);
const renderer = fileURLToPath(new URL('./render-omnivoice.py', import.meta.url));

function streetJobs(speaker, lines) {
  return Object.entries(lines).flatMap(([kind, variants]) => variants.map((text, index) => ({
    id: streetClip(kind, index, speaker), speaker, text,
  })));
}

const sceneJobs = (scenes, clip) => Object.entries(scenes).flatMap(([scene, lines]) =>
  lines.map(([speaker, text], index) => ({ id: clip(scene, index), speaker, text })));

const sharedScenes = [
  ...sceneJobs(courierScenes, courierClip),
  ...sceneJobs(neighborhoodLines, neighborhoodClip),
  ...sceneJobs(disputeLines, disputeClip),
];

const allJobs = [
  ...Object.entries(playerRemarks).flatMap(([speaker, lines]) => lines.map((_, index) => {
    const { clip: id, text } = getPlayerRemark(speaker, index);
    return { id, speaker, text };
  })),
  ...streetJobs('miki', mikiLines),
  ...streetJobs('komsija', neighborLines),
  ...streetJobs('komsinica', neighborLines),
  ...sharedScenes,
  ...sceneJobs(boilerLines, boilerClip),
  ...Object.entries(characterLines).flatMap(([character, lines]) => [
    ...streetJobs('miki', Object.fromEntries(Object.entries(mikiLines).filter(([kind]) => !lines[kind]))),
    ...sharedScenes.filter(({ speaker }) => speaker === 'miki'),
  ].map(({ id, speaker, text }) => ({
    id: voiceClipFor(character, speaker, id), speaker: character, text: playerLineFor(character, id, text),
  }))),
  ...satireCases.flatMap(episode => episode.stages.flatMap((stage, index) => stage.line ? [
    { id: satireClip(episode.id, index), speaker: episode.id, text: stage.line },
  ] : [])),
  { id: 'satire-wrong-copy', speaker: 'radeta', text: wrongCopy },
  ...Object.entries({ intro: mikiOpeners, reply: mikiDebriefs, coffee: mikiStoryCoffee, street: mikiPoliticalReplies }).flatMap(([kind, lines]) =>
    Object.entries(lines).map(([id, text]) => ({ id: mikiStoryClip(kind, id), speaker: 'miki', text }))),
  ...studentChapter.stages.flatMap((stage, index) => (stage.exchange ?? []).map(([speaker, text], lineIndex) => ({
    id: mikiStoryClip('students', `${index + 1}-${lineIndex + 1}`), speaker, text,
  }))),
  ...Object.entries(characterLines).flatMap(([character, lines]) => Object.entries(lines).map(([key, text]) => ({
    id: characterClip(character, key), speaker: character, text,
  }))),
  ...Object.entries(studentSceneVariants).flatMap(([character, stages]) =>
    Object.entries(stages).flatMap(([stage, lines]) => lines.map(([speaker, text], index) => ({
      id: characterSceneClip(character, Number(stage), index), speaker: speaker === 'miki' ? character : speaker, text,
    })))),
];

const jobs = allJobs.filter(({ id }) => !prefixes.length || prefixes.some(prefix => id.startsWith(prefix)));
if (!jobs.length) throw new Error('No dialogue matches the supplied prefixes.');
const scratch = await mkdtemp(join(tmpdir(), 'belgrade-dialogue-'));
try {
  const manifest = join(scratch, 'lines.json');
  await writeFile(manifest, JSON.stringify(jobs));
  const render = execFile(python, [renderer, resolve(modelPath), manifest, scratch]);
  render.child.stdout.pipe(process.stdout);
  render.child.stderr.pipe(process.stderr);
  await render;
  const durations = prefixes.length ? JSON.parse(await readFile(durationFile, 'utf8')) : {};
  for (const { id } of jobs) {
    const recording = join(scratch, `${id}.wav`);
    const file = join(scratch, `${id}.mp3`);
    const filter = (id === 'courier-call-1' || id.startsWith('bojler-home-')) ? 'highpass=f=260,lowpass=f=3400' : 'highpass=f=78';
    await execFile('ffmpeg', ['-v', 'error', '-y', '-i', recording,
      '-af', `${filter},loudnorm=I=-17:TP=-2:LRA=6`,
      '-ac', '1', '-ar', '24000', '-b:a', '48k', file]);
    const { stdout } = await execFile('ffprobe', ['-v', 'error', '-show_entries', 'format=duration',
      '-of', 'csv=p=0', file]);
    const seconds = Number(stdout.trim());
    if (!(seconds > .4 && seconds < 16)) throw new Error(`Unexpected duration for ${id}`);
    durations[id] = Math.round(seconds * 100) / 100;
  }
  await mkdir(output, { recursive: true });
  await Promise.all(jobs.map(({ id }) => copyFile(join(scratch, `${id}.mp3`), join(output, `${id}.mp3`))));
  await writeFile(durationFile, JSON.stringify(durations, null, 2) + '\n');
  console.log(`Rendered ${jobs.length} Serbian lines.`);
} finally {
  await rm(scratch, { recursive: true, force: true });
}

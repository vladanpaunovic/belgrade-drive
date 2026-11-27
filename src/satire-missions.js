import { studentChapter, studentUnlock } from './miki-story.js';
import { characterLines } from './player-dialogue.js';
import { satireCases } from './satire-cases.js';

const saveKey = 'belgrade-drive.satire';
const episodes = [...satireCases, studentChapter];

function completedCases(key) {
  try {
    const data = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(data)) return new Set(episodes.filter(episode => data.includes(episode.id)).map(episode => episode.id));
  } catch { /* Use session progress if browser storage is unavailable. */ }
  return new Set();
}

export function createSatireMissions({ profile, payoff, startShared, elements }) {
  const { board, roster, progress, boardStatus, close, open, cover, area, selectedTitle, summary, reference, launch } = elements;
  const roleLines = characterLines[profile.character];
  const progressKey = roleLines ? `${saveKey}:${profile.character}` : saveKey;
  const done = completedCases(progressKey);
  let selected = satireCases[0];

  const jobsDone = () => satireCases.filter(episode => done.has(episode.id)).length;
  const locked = episode => episode === studentChapter && !roleLines && jobsDone() < studentUnlock && !done.has(episode.id);

  function renderBoard() {
    progress.textContent = `${episodes.filter(({ id }) => done.has(id)).length} of ${episodes.length} missions complete`;
    for (const { id } of episodes) {
      const button = roster.querySelector(`[data-episode="${id}"]`);
      button.lastElementChild.textContent = done.has(id) ? '✓' : '';
      button.setAttribute('aria-pressed',String(selected.id===id));
    }
    cover.hidden = selected === studentChapter;
    if (!cover.hidden) {
      cover.src = `${import.meta.env.BASE_URL}textures/satire/${selected.id}.webp`;
      cover.alt = `Caricature of ${selected.name}`;
    }
    reference.hidden = !selected.reference;
    if (selected.reference) reference.href = selected.reference;
    area.textContent = selected.area;
    selectedTitle.textContent = selected.title;
    summary.textContent = selected === studentChapter ? selected.summary : `${selected.summary} ${payoff(selected)}`;
    launch.textContent = done.has(selected.id) ? 'Replay mission' : 'Start mission';
    launch.disabled = locked(selected);
    if (launch.disabled) {
      const remaining = studentUnlock - jobsDone();
      boardStatus.textContent = `Meet Milica at Studentski trg after you finish ${remaining} more ${remaining === 1 ? 'mission' : 'missions'} for the first time.`;
    }
  }

  for (const episode of episodes) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'satire-case';
    button.dataset.episode = episode.id;
    const copy = document.createElement('span');
    const name = document.createElement('strong');
    name.textContent = episode.boardName ?? episode.name;
    const heading = document.createElement('b');
    heading.textContent = episode.title;
    copy.append(name, heading);
    const cue = document.createElement('span');
    cue.className = 'satire-play';
    cue.setAttribute('aria-hidden','true');
    button.append(copy, cue);
    button.addEventListener('click', () => {
      selected = episode;
      boardStatus.textContent = '';
      renderBoard();
    });
    roster.append(button);
  }

  function openBoard() {
    for (const id of completedCases(progressKey)) done.add(id);
    boardStatus.textContent = '';
    renderBoard();
    board.showModal();
  }
  open.addEventListener('click',openBoard);
  launch.addEventListener('click', () => {
    if (locked(selected)) return;
    if (startShared(selected.id)) board.close();
    else boardStatus.textContent = 'Wait until you reconnect to start a shared mission.';
  });
  close.addEventListener('click', () => board.close());

  function record(id) {
    for (const known of completedCases(progressKey)) done.add(known);
    done.add(id);
    try { localStorage.setItem(progressKey, JSON.stringify([...done])); } catch { /* Session progress remains available. */ }
  }

  return { openBoard, record, get open() { return board.open; } };
}

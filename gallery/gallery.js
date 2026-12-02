// YT Snap gallery: videos on the left, screenshots of the selected video on the right.
// Notes save themselves while you type. Copy/PDF/ZIP code lives in export.js.

import { listShots, updateNote, deleteShot, deleteShotsForVideo } from '../db.js';
import { copyImage, copyAllImages, exportPdf, exportZip, formatDate } from './export.js';

const $ = id => document.getElementById(id);
const els = {
  total: $('total'), videoList: $('video-list'), main: $('main'),
  empty: $('empty'), emptyHelp: $('empty-help'), videoView: $('video-view'),
  videoTitle: $('video-title'), videoMeta: $('video-meta'), videoLink: $('video-link'),
  grid: $('grid'), pdfLayout: $('pdf-layout'), pdfLinks: $('pdf-links'),
  lightbox: $('lightbox'), lbImage: $('lb-image'), lbTime: $('lb-time'), lbCount: $('lb-count'), lbNote: $('lb-note'),
  status: $('status')
};

let videos = [];                 // [{ videoId, title, url, shots (sorted by time), latest }], newest first
let selectedId = new URLSearchParams(location.search).get('video');
const imageUrls = new Map();     // shot id -> temporary URL used to show the image
const pendingNotes = new Map();  // shot id -> note waiting to be saved
let lightboxIndex = -1;
let refreshWaiting = false;

init();

async function init() {
  wireUp();
  await reload();
  showShortcutHelp();

  // background.js announces new screenshots, so an open gallery updates by itself.
  chrome.runtime.onMessage.addListener(message => {
    if (message.type === 'shots-changed') refreshSoon();
  });
}

// ---------- Data ----------

async function reload() {
  await saveAllNotes();
  const shots = await listShots();
  videos = groupByVideo(shots);
  if (!videos.some(v => v.videoId === selectedId)) selectedId = videos[0]?.videoId ?? null;
  forgetOldImageUrls(shots);
  renderSidebar();
  renderVideo();
  if (!els.lightbox.hidden) {
    const count = currentVideo()?.shots.length ?? 0;
    if (count === 0) closeLightbox();
    else showLightboxImage(Math.min(lightboxIndex, count - 1));
  }
}

function groupByVideo(shots) {
  const byId = new Map();
  for (const shot of shots) {
    if (!byId.has(shot.videoId)) {
      byId.set(shot.videoId, {
        videoId: shot.videoId,
        title: shot.videoTitle,
        url: `https://www.youtube.com/watch?v=${shot.videoId}`,
        shots: [],
        latest: 0
      });
    }
    const video = byId.get(shot.videoId);
    video.shots.push(shot);
    if (shot.capturedAt > video.latest) {
      video.latest = shot.capturedAt;
      video.title = shot.videoTitle; // newest title wins, in case it was renamed
    }
  }
  const list = [...byId.values()];
  list.forEach(video => video.shots.sort((a, b) => a.timeSec - b.timeSec));
  return list.sort((a, b) => b.latest - a.latest);
}

function currentVideo() {
  return videos.find(v => v.videoId === selectedId) || null;
}

function imageUrl(shot) {
  if (!imageUrls.has(shot.id)) imageUrls.set(shot.id, URL.createObjectURL(shot.image));
  return imageUrls.get(shot.id);
}

function forgetOldImageUrls(shots) {
  const stillThere = new Set(shots.map(s => s.id));
  for (const [id, url] of imageUrls) {
    if (!stillThere.has(id)) {
      URL.revokeObjectURL(url);
      imageUrls.delete(id);
    }
  }
}

// Don't rebuild the page under your fingers while you're typing a note; wait until you leave the box.
function refreshSoon() {
  if (document.activeElement?.classList.contains('note')) refreshWaiting = true;
  else reload();
}

// ---------- Sidebar ----------

function renderSidebar() {
  const total = videos.reduce((sum, v) => sum + v.shots.length, 0);
  els.total.textContent = `${plural(total, 'shot')} · ${plural(videos.length, 'video')}`;

  els.videoList.replaceChildren(...videos.map(video => {
    const button = make('button', 'video-item' + (video.videoId === selectedId ? ' active' : ''));
    const thumb = make('img');
    thumb.src = imageUrl(video.shots[0]);
    thumb.alt = '';
    const text = make('div');
    text.append(
      make('span', 'title', video.title),
      make('span', 'meta', `${plural(video.shots.length, 'shot')} · ${formatDate(video.latest)}`)
    );
    button.append(thumb, text);
    button.title = video.title;
    button.addEventListener('click', () => selectVideo(video.videoId));
    const item = make('li');
    item.append(button);
    return item;
  }));
}

async function selectVideo(videoId) {
  if (videoId === selectedId) return;
  await saveAllNotes();
  selectedId = videoId;
  history.replaceState(null, '', `?video=${encodeURIComponent(videoId)}`);
  renderSidebar();
  renderVideo();
  els.main.scrollTop = 0;
}

// ---------- Screenshots of the selected video ----------

let renderedVideoId = null;

function renderVideo() {
  const video = currentVideo();
  els.empty.hidden = Boolean(video);
  els.videoView.hidden = !video;
  if (!video) {
    renderedVideoId = null;
    document.title = 'YT Snap Gallery';
    return;
  }

  // Keep the scroll position when the same video is redrawn (e.g. after a delete).
  const scroll = renderedVideoId === video.videoId ? els.main.scrollTop : 0;
  renderedVideoId = video.videoId;

  document.title = `${video.title} · YT Snap`;
  els.videoTitle.textContent = video.title;
  els.videoLink.href = video.url;
  els.videoMeta.textContent = `${plural(video.shots.length, 'shot')} · last ${formatDate(video.latest)}`;
  els.grid.replaceChildren(...video.shots.map((shot, index) => makeCard(shot, index)));
  els.main.scrollTop = scroll;
}

function makeCard(shot, index) {
  const card = make('article', 'card');

  const thumb = make('img', 'thumb');
  thumb.src = imageUrl(shot);
  thumb.alt = `Screenshot at ${shot.timeText}`;
  thumb.loading = 'lazy';
  thumb.addEventListener('click', () => openLightbox(index));

  const bar = make('div', 'card-bar');
  const time = make('a', 'time', shot.timeText);
  time.href = shot.videoUrl;
  time.target = '_blank';
  time.rel = 'noopener';
  time.title = 'Open the video at this moment';

  const copyButton = make('button', 'btn small', 'Copy');
  copyButton.title = 'Copy this image, then paste it anywhere with Ctrl+V';
  copyButton.addEventListener('click', () =>
    runTask(copyButton, 'Copying…', async () => {
      await copyImage(shot.image);
      return 'Image copied. Paste it with Ctrl+V';
    }, 'Copied ✓')
  );

  const deleteButton = make('button', 'btn small danger', 'Delete');
  deleteButton.addEventListener('click', () => deleteWithSecondClick(deleteButton, shot));
  bar.append(time, copyButton, deleteButton);

  const noteWrap = make('div', 'note-wrap');
  const note = make('textarea', 'note');
  note.placeholder = 'Add a note…';
  note.value = shot.note || '';
  note.rows = 2;
  const savedFlag = make('span', 'saved-flag');
  note.addEventListener('input', () => queueNoteSave(shot, note.value, savedFlag));
  note.addEventListener('blur', async () => {
    await saveNote(shot.id);
    if (refreshWaiting) {
      refreshWaiting = false;
      reload();
    }
  });
  noteWrap.append(note, savedFlag);

  card.append(thumb, bar, noteWrap);
  return card;
}

// ---------- Notes (auto-save) ----------

function queueNoteSave(shot, text, flag) {
  shot.note = text; // so the viewer and exports see it right away
  clearTimeout(pendingNotes.get(shot.id)?.timer);
  flag.textContent = '';
  pendingNotes.set(shot.id, { text, flag, timer: setTimeout(() => saveNote(shot.id), 600) });
}

async function saveNote(id) {
  const pending = pendingNotes.get(id);
  if (!pending) return;
  pendingNotes.delete(id);
  clearTimeout(pending.timer);
  try {
    await updateNote(id, pending.text);
    pending.flag.textContent = 'Saved';
    setTimeout(() => { pending.flag.textContent = ''; }, 1500);
  } catch (error) {
    pending.flag.textContent = 'Not saved!';
    showStatus(`Couldn't save the note: ${error.message}`, true);
  }
}

function saveAllNotes() {
  return Promise.all([...pendingNotes.keys()].map(saveNote));
}

// Last chance to save a note if the tab is closed right after typing.
window.addEventListener('pagehide', () => { saveAllNotes(); });

// ---------- Deleting ----------

// First click arms the button ("Sure?"), second click within 3 seconds deletes.
async function deleteWithSecondClick(button, shot) {
  if (!button.classList.contains('armed')) {
    button.classList.add('armed');
    button.textContent = 'Sure?';
    setTimeout(() => {
      button.classList.remove('armed');
      button.textContent = 'Delete';
    }, 3000);
    return;
  }
  pendingNotes.delete(shot.id);
  await deleteShot(shot.id);
  await reload();
  showStatus(`Deleted the screenshot at ${shot.timeText}`);
}

async function deleteWholeVideo() {
  const video = currentVideo();
  if (!video) return;
  const ok = confirm(`Delete all ${plural(video.shots.length, 'screenshot')} of\n"${video.title}"?\n\nThis can't be undone.`);
  if (!ok) return;
  video.shots.forEach(shot => pendingNotes.delete(shot.id));
  await deleteShotsForVideo(video.videoId);
  selectedId = null; // reload() picks the next video
  await reload();
  showStatus('Deleted all screenshots of that video');
}

// ---------- Full-size viewer ----------

function openLightbox(index) {
  els.lightbox.hidden = false;
  showLightboxImage(index);
}

function showLightboxImage(index) {
  const shots = currentVideo()?.shots || [];
  if (!shots.length) return closeLightbox();
  lightboxIndex = Math.max(0, Math.min(index, shots.length - 1));
  const shot = shots[lightboxIndex];
  els.lbImage.src = imageUrl(shot);
  els.lbImage.alt = `Screenshot at ${shot.timeText}`;
  els.lbTime.textContent = shot.timeText;
  els.lbTime.href = shot.videoUrl;
  els.lbCount.textContent = `${lightboxIndex + 1} / ${shots.length}`;
  els.lbNote.textContent = shot.note || '';
  els.lightbox.querySelector('.lb-prev').disabled = lightboxIndex === 0;
  els.lightbox.querySelector('.lb-next').disabled = lightboxIndex === shots.length - 1;
}

function closeLightbox() {
  els.lightbox.hidden = true;
  lightboxIndex = -1;
}

// ---------- Buttons and keys ----------

function wireUp() {
  els.lightbox.querySelector('.lb-close').addEventListener('click', closeLightbox);
  els.lightbox.querySelector('.lb-prev').addEventListener('click', () => showLightboxImage(lightboxIndex - 1));
  els.lightbox.querySelector('.lb-next').addEventListener('click', () => showLightboxImage(lightboxIndex + 1));
  els.lightbox.addEventListener('click', event => {
    if (event.target === els.lightbox) closeLightbox(); // click on the dark background
  });

  document.addEventListener('keydown', event => {
    if (els.lightbox.hidden) return;
    if (event.key === 'Escape') closeLightbox();
    else if (event.key === 'ArrowLeft') showLightboxImage(lightboxIndex - 1);
    else if (event.key === 'ArrowRight') showLightboxImage(lightboxIndex + 1);
    else return;
    event.preventDefault();
  });

  // Remember the PDF layout and "Clickable links" choices (only in this browser; fine if
  // they're forgotten). Links are off unless you tick the box.
  try {
    const saved = localStorage.getItem('pdfPerPage');
    if (saved) els.pdfLayout.value = saved;
    els.pdfLinks.checked = localStorage.getItem('pdfLinks') === 'on';
  } catch {}
  els.pdfLayout.addEventListener('change', () => {
    try { localStorage.setItem('pdfPerPage', els.pdfLayout.value); } catch {}
  });
  els.pdfLinks.addEventListener('change', () => {
    try { localStorage.setItem('pdfLinks', els.pdfLinks.checked ? 'on' : 'off'); } catch {}
  });

  $('copy-all').addEventListener('click', event =>
    runTask(event.currentTarget, 'Copying…', async () => {
      const video = currentVideo();
      await copyAllImages(video);
      return `Copied ${plural(video.shots.length, 'screenshot')} as one tall image. Paste it with Ctrl+V`;
    }, 'Copied ✓')
  );
  $('export-pdf').addEventListener('click', event =>
    runTask(event.currentTarget, 'Making PDF…', () =>
      exportPdf(currentVideo(), els.pdfLayout.value, { links: els.pdfLinks.checked }))
  );
  $('export-zip').addEventListener('click', event =>
    runTask(event.currentTarget, 'Zipping…', () => exportZip([currentVideo()]))
  );
  $('zip-everything').addEventListener('click', event => {
    if (!videos.length) return showStatus('Nothing to export yet');
    runTask(event.currentTarget, 'Zipping…', () => exportZip(videos));
  });
  $('delete-video').addEventListener('click', deleteWholeVideo);
}

// Runs a button's job: shows a "working" label, then the result message (or the error).
// The job starts immediately (no waiting before it), which the clipboard needs.
async function runTask(button, busyLabel, job, doneLabel) {
  if (button.disabled) return;
  const label = button.textContent;
  button.disabled = true;
  button.textContent = busyLabel;
  try {
    const message = await job();
    if (message) showStatus(message);
    if (doneLabel) {
      button.textContent = doneLabel;
      await new Promise(resolve => setTimeout(resolve, 1200));
    }
  } catch (error) {
    console.error('[YT Snap]', error);
    showStatus(`Something went wrong: ${error.message || error}`, true);
  } finally {
    button.disabled = false;
    button.textContent = label;
  }
}

async function showShortcutHelp() {
  const commands = await chrome.commands.getAll();
  const key = commands.find(c => c.name === 'capture-frame')?.shortcut;
  els.emptyHelp.textContent = key
    ? `Open a YouTube video and press ${key}, or click the camera button in the player.`
    : 'Open a YouTube video and click the camera button in the player (or set a shortcut at chrome://extensions/shortcuts).';
}

// ---------- Small helpers ----------

let statusTimer = null;
function showStatus(text, isError = false) {
  els.status.textContent = text;
  els.status.classList.toggle('error', isError);
  els.status.classList.add('show');
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => els.status.classList.remove('show'), isError ? 6000 : 3000);
}

function make(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text != null) el.textContent = text;
  return el;
}

function plural(count, word) {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

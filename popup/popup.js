// Toolbar popup: shot count for the video in the current tab, total count, and "Open Gallery".

import { countShotsForVideo, countAllShots } from '../db.js';

const currentBox = document.getElementById('current');
let currentVideoId = null;

document.getElementById('open-gallery').addEventListener('click', () => {
  // Open the gallery on the current video, if there is one.
  const query = currentVideoId ? `?video=${encodeURIComponent(currentVideoId)}` : '';
  chrome.tabs.create({ url: chrome.runtime.getURL('gallery/gallery.html') + query });
  window.close();
});

showCurrentVideo();
showTotal();
showShortcut();

async function showCurrentVideo() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const video = await getVideoInTab(tab);

  currentBox.replaceChildren();
  if (!video) {
    addText(currentBox, 'p', 'muted', 'Open a YouTube video to take screenshots.');
    return;
  }

  currentVideoId = video.videoId;
  const count = await countShotsForVideo(video.videoId);
  addText(currentBox, 'p', 'video-title', video.title || 'Untitled video');
  const countLine = addText(currentBox, 'p', 'count', String(count));
  addText(countLine, 'span', '', count === 1 ? ' shot of this video' : ' shots of this video');
}

// Which video is in this tab: ask content.js (it knows what's playing right now). If it isn't
// running yet, background.js adds it first. Last resort: read the tab's address and title.
async function getVideoInTab(tab) {
  if (!tab?.id) return null;
  try {
    const status = await chrome.runtime.sendMessage({ type: 'ensure-content-script', tabId: tab.id });
    if (status?.ready) {
      const video = await chrome.tabs.sendMessage(tab.id, { type: 'get-current-video' });
      if (video?.videoId) return video;
    }
  } catch (error) {
    console.warn('[YT Snap] Could not ask the page:', error);
  }
  return videoFromTabAddress(tab);
}

function videoFromTabAddress(tab) {
  if (!tab.url) return null;
  const url = new URL(tab.url);
  if (url.hostname !== 'www.youtube.com') return null;
  const match = url.pathname.match(/^\/(?:shorts|live)\/([\w-]{11})/);
  const videoId = url.searchParams.get('v') || (match && match[1]);
  if (!videoId) return null;
  const title = (tab.title || '').replace(/^\(\d+\)\s*/, '').replace(/\s*-\s*YouTube$/, '');
  return { videoId, title };
}

async function showTotal() {
  const total = await countAllShots();
  document.getElementById('total').textContent = `${total} ${total === 1 ? 'shot' : 'shots'} saved in total`;
}

async function showShortcut() {
  const line = document.getElementById('shortcut');
  const commands = await chrome.commands.getAll();
  const key = commands.find(c => c.name === 'capture-frame')?.shortcut;
  line.textContent = key ? `Shortcut: ${key}  ·  ` : 'No shortcut set  ·  ';
  const link = document.createElement('a');
  link.href = '#';
  link.textContent = 'change';
  // chrome:// pages can't be opened by a normal link, only with chrome.tabs.create.
  link.addEventListener('click', event => {
    event.preventDefault();
    chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
  });
  line.appendChild(link);
}

function addText(parent, tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  el.textContent = text;
  parent.appendChild(el);
  return el;
}

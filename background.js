// YT Snap background service worker.
// - Hotkey pressed -> tell the YouTube tab to capture (content.js does the actual work).
// - content.js sends a finished image -> save it to the database, tell open gallery pages.
// - content.js asks for a screen capture (fallback) -> take one with chrome.tabs.captureVisibleTab.
// - Makes sure content.js is running in YouTube tabs, including tabs that were open before the
//   extension was installed or reloaded (Chrome doesn't add it to those by itself).

import { addShotUnlessDuplicate } from './db.js';

chrome.runtime.onInstalled.addListener(async () => {
  const tabs = await chrome.tabs.query({ url: 'https://www.youtube.com/*' });
  for (const tab of tabs) ensureContentScript(tab.id);
});

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command !== 'capture-frame' || !tab?.id) return;
  if (await ensureContentScript(tab.id)) {
    chrome.tabs.sendMessage(tab.id, { type: 'capture' }).catch(() => flashBadge(tab.id));
  } else {
    flashBadge(tab.id); // not a YouTube tab
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  let work;
  if (message.type === 'save-shot') work = saveShot(message.shot);
  else if (message.type === 'capture-screen') work = captureScreen(sender.tab);
  else if (message.type === 'ensure-content-script') work = ensureContentScript(message.tabId).then(ready => ({ ready }));
  else return false;

  work.then(
    result => sendResponse({ ok: true, ...result }),
    error => sendResponse({ ok: false, error: error?.message || String(error) })
  );
  return true; // tells Chrome we'll answer later (asynchronously)
});

// Returns true if content.js is running in the tab (injecting it if needed), false if it can't be
// (not a YouTube page).
async function ensureContentScript(tabId) {
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'ping' });
    return true;
  } catch {
    // Not running yet; try to add it.
  }
  try {
    await chrome.scripting.insertCSS({ target: { tabId }, files: ['content.css'] });
    await chrome.scripting.executeScript({ target: { tabId }, files: ['page-bridge.js'], world: 'MAIN' });
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
    return true;
  } catch {
    return false; // no permission for this page, i.e. not YouTube
  }
}

async function saveShot(shot) {
  // Messages can only carry text, so the image arrives as a data URL. Store it as a Blob (smaller).
  const image = await (await fetch(shot.imageDataUrl)).blob();
  const { imageDataUrl, ...rest } = shot;
  const result = await addShotUnlessDuplicate({ ...rest, image, note: '' });
  if (result.saved) {
    // Let an open gallery page refresh. Fails harmlessly if no gallery is open.
    chrome.runtime.sendMessage({ type: 'shots-changed', videoId: shot.videoId }).catch(() => {});
  }
  return result;
}

// Fallback: screenshot of the visible part of the tab. content.js crops it to the video.
async function captureScreen(tab) {
  const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
  return { dataUrl };
}

function flashBadge(tabId) {
  chrome.action.setBadgeBackgroundColor({ color: '#d93025', tabId });
  chrome.action.setBadgeText({ text: '!', tabId });
  chrome.action.setTitle({ tabId, title: 'YT Snap: open a YouTube video first' });
  setTimeout(() => {
    chrome.action.setBadgeText({ text: '', tabId }).catch(() => {});
    chrome.action.setTitle({ tabId, title: 'YT Snap' }).catch(() => {});
  }, 3000);
}

// YT Snap content script. Runs on every youtube.com page, because YouTube switches videos
// without reloading the page.
// When asked to capture, it grabs the current video frame, collects the title/time/link of the
// video playing RIGHT NOW, sends it all to background.js to save, and shows a toast.
//
// Everything is wrapped in a function so the script can be injected again (after the extension is
// reloaded) without clashing with the old copy that is still sitting in the page.
(() => {

  const JPEG_QUALITY = 0.92;
  const TOAST_MS = 2000;

  let busy = false; // ignore new presses while a capture is still running

  // Only ONE copy of this script may act in a tab. Two copies can end up in the same tab, e.g. when
  // background.js injects one while the page is still loading and Chrome then adds the manifest copy
  // too. Both would capture on one press: the first saves, the second is refused as a duplicate and
  // its "Already saved" toast replaces the "Saved" one. So each copy writes its own id on the page
  // (the page's DOM is shared by every copy), and only the copy whose id is still there does anything.
  const COPY_ID = Math.random().toString(36).slice(2);
  document.documentElement.dataset.ytsnapCopy = COPY_ID;
  const isCurrentCopy = () => document.documentElement.dataset.ytsnapCopy === COPY_ID;

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!isCurrentCopy()) return; // a newer copy answers instead
    if (message.type === 'ping') {
      sendResponse({ ok: true }); // background.js checks this to know the script is running
    } else if (message.type === 'capture') {
      capture();
      sendResponse({ ok: true });
    } else if (message.type === 'get-current-video') {
      sendResponse(getCurrentVideoForPopup());
    }
  });

  // ---------- Capture ----------

  async function capture() {
    if (busy || !isCurrentCopy()) return;
    busy = true;
    try {
      const video = findMainVideo();
      if (!video) return toast('No video found on this page', 'error');

      const player = video.closest('.html5-video-player');
      if (player && (player.classList.contains('ad-showing') || player.classList.contains('ad-interrupting'))) {
        return toast('Ad playing, not saved', 'warn');
      }
      if (video.readyState < 2 || !video.videoWidth) return toast('Video not ready yet', 'warn');

      // Read everything at the moment of the press, so it matches the frame.
      const { videoId, title } = getVideoInfo(video);
      if (!videoId) return toast("Couldn't tell which video this is", 'error');
      const timeSec = video.currentTime;

      let frame;
      try {
        frame = frameFromVideo(video);
      } catch (videoError) {
        console.warn('[YT Snap] Drawing the video failed, using screen capture instead:', videoError);
        frame = await frameFromScreen(video, player);
      }

      const shot = {
        videoId,
        videoTitle: title,
        videoUrl: `https://www.youtube.com/watch?v=${videoId}&t=${Math.floor(timeSec)}s`,
        timeSec,
        timeText: formatTime(timeSec),
        capturedAt: Date.now(),
        width: frame.width,
        height: frame.height,
        source: frame.source,
        imageDataUrl: frame.dataUrl
      };

      const result = await chrome.runtime.sendMessage({ type: 'save-shot', shot });
      if (!result?.ok) throw new Error(result?.error || 'Saving failed');

      if (result.saved) {
        toast(`📸 Saved at ${shot.timeText} (${result.count} ${result.count === 1 ? 'shot' : 'shots'})`, 'ok');
      } else {
        toast(`Already saved at ${result.duplicateAt}, skipped`, 'warn');
      }
    } catch (error) {
      console.error('[YT Snap]', error);
      toast(friendlyError(error), 'error');
    } finally {
      busy = false;
    }
  }

  // Normal path: draw the <video> element onto a canvas at its real resolution.
  // Only the video pixels are drawn, so controls, overlays and the cursor are never included.
  function frameFromVideo(video) {
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvasToFrame(canvas, 'video');
  }

  // Fallback path: hide the player controls, screenshot the visible tab (done by background.js),
  // then crop the screenshot to where the video is on screen.
  async function frameFromScreen(video, player) {
    const area = visibleVideoArea(video);
    if (!area) throw new Error('Video is off-screen, scroll to it and try again');

    const viewportWidth = window.innerWidth;
    document.documentElement.classList.add('ytsnap-capturing');
    player?.classList.add('ytsnap-capturing');
    let response;
    try {
      await waitForRepaint();
      response = await chrome.runtime.sendMessage({ type: 'capture-screen' });
    } finally {
      document.documentElement.classList.remove('ytsnap-capturing');
      player?.classList.remove('ytsnap-capturing');
    }
    if (!response?.ok) throw new Error(response?.error || 'Screen capture failed');

    const image = await loadImage(response.dataUrl);
    const scale = image.naturalWidth / viewportWidth; // screen pixels per CSS pixel (zoom, high-DPI)
    const sx = Math.round(area.x * scale);
    const sy = Math.round(area.y * scale);
    const sw = Math.round(area.width * scale);
    const sh = Math.round(area.height * scale);

    const canvas = document.createElement('canvas');
    canvas.width = sw;
    canvas.height = sh;
    canvas.getContext('2d').drawImage(image, sx, sy, sw, sh, 0, 0, sw, sh);
    return canvasToFrame(canvas, 'screenshot');
  }

  // Checks the image isn't blank, then encodes it as JPEG.
  // Throws if the canvas is "tainted" (browser blocks reading it) or the frame is all black
  // (usually a DRM-protected video).
  function canvasToFrame(canvas, source) {
    if (looksBlack(canvas)) {
      const error = new Error('Frame is black (protected video or a dark scene), not saved');
      error.blackFrame = true;
      throw error;
    }
    return {
      dataUrl: canvas.toDataURL('image/jpeg', JPEG_QUALITY),
      width: canvas.width,
      height: canvas.height,
      source
    };
  }

  // Shrinks the image to 32x32 and checks whether every pixel is nearly black.
  function looksBlack(canvas) {
    const small = document.createElement('canvas');
    small.width = small.height = 32;
    const ctx = small.getContext('2d');
    ctx.drawImage(canvas, 0, 0, 32, 32);
    const pixels = ctx.getImageData(0, 0, 32, 32).data;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] > 16 || pixels[i + 1] > 16 || pixels[i + 2] > 16) return false;
    }
    return true;
  }

  // ---------- Finding the video and its details ----------

  // YouTube pages can have several <video> elements (main player, Shorts, hover previews on the
  // home page). Pick the largest one on screen that isn't a hover preview.
  function findMainVideo() {
    const videos = [...document.querySelectorAll('video')]
      .filter(v => !v.closest('#inline-preview-player, ytd-video-preview'));
    let best = null;
    let bestArea = 0;
    for (const video of videos) {
      const area = visibleVideoArea(video);
      const size = area ? area.width * area.height : 0;
      if (size > bestArea) {
        best = video;
        bestArea = size;
      }
    }
    return best;
  }

  // Which video is playing, read from the player itself (most reliable), with the URL and the page
  // heading as backups. See page-bridge.js for why this goes through an event.
  function getVideoInfo(video) {
    const player = video.closest('.html5-video-player');
    let fromPlayer = null;
    if (player) {
      document.querySelectorAll('[data-ytsnap-target]').forEach(el => el.removeAttribute('data-ytsnap-target'));
      player.setAttribute('data-ytsnap-target', '');
      fromPlayer = askPageForVideoData();
      player.removeAttribute('data-ytsnap-target');
    }
    const videoId = fromPlayer?.videoId || videoIdFromUrl(location.href);
    const title = fromPlayer?.title || titleFromPage(videoId) || 'Untitled video';
    return { videoId, title };
  }

  // page-bridge.js runs in YouTube's own page context, where it can call the player's
  // getVideoData(). Events are delivered immediately, so the answer is ready right after dispatch.
  function askPageForVideoData() {
    let answer = null;
    const onAnswer = event => {
      try { answer = JSON.parse(event.detail); } catch { answer = null; }
    };
    document.addEventListener('ytsnap:video-data', onAnswer);
    document.dispatchEvent(new CustomEvent('ytsnap:get-video-data'));
    document.removeEventListener('ytsnap:video-data', onAnswer);
    return answer;
  }

  function videoIdFromUrl(href) {
    const url = new URL(href);
    if (url.searchParams.get('v')) return url.searchParams.get('v');
    const match = url.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]{11})/);
    return match ? match[1] : null;
  }

  function titleFromPage(videoId) {
    // The watch page heading, but only if it belongs to this video (it can lag behind when switching).
    const watchPage = document.querySelector('ytd-watch-flexy');
    if (watchPage && watchPage.getAttribute('video-id') === videoId) {
      const heading = document.querySelector('ytd-watch-metadata h1')?.textContent.trim();
      if (heading) return heading;
    }
    return document.title.replace(/^\(\d+\)\s*/, '').replace(/\s*-\s*YouTube$/, '').trim();
  }

  // For the popup: which video is on this page right now (even if it hasn't loaded enough to capture).
  function getCurrentVideoForPopup() {
    const video = findMainVideo();
    if (video) {
      const info = getVideoInfo(video);
      if (info.videoId) return info;
    }
    const videoId = videoIdFromUrl(location.href);
    return videoId ? { videoId, title: titleFromPage(videoId) } : null;
  }

  // ---------- Small helpers ----------

  // Where the actual picture is on screen (the <video> box can include black bars), limited to the
  // part inside the browser window. Returns null if none of it is visible.
  function visibleVideoArea(video) {
    if (!video.videoWidth || !video.videoHeight) return null;
    const box = video.getBoundingClientRect();
    if (!box.width || !box.height) return null;

    const videoRatio = video.videoWidth / video.videoHeight;
    let width = box.width;
    let height = box.height;
    if (width / height > videoRatio) width = height * videoRatio;
    else height = width / videoRatio;
    const left = box.left + (box.width - width) / 2;
    const top = box.top + (box.height - height) / 2;

    const x1 = Math.max(0, left);
    const y1 = Math.max(0, top);
    const x2 = Math.min(window.innerWidth, left + width);
    const y2 = Math.min(window.innerHeight, top + height);
    if (x2 - x1 < 2 || y2 - y1 < 2) return null;
    return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
  }

  // 75 -> "01:15", 3725 -> "1:02:05"
  function formatTime(totalSeconds) {
    const s = Math.floor(totalSeconds);
    const hours = Math.floor(s / 3600);
    const minutes = Math.floor((s % 3600) / 60);
    const seconds = String(s % 60).padStart(2, '0');
    return hours > 0
      ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}`
      : `${String(minutes).padStart(2, '0')}:${seconds}`;
  }

  function waitForRepaint() {
    return new Promise(resolve =>
      requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 50)))
    );
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Could not read the screen capture'));
      image.src = src;
    });
  }

  function friendlyError(error) {
    const text = error?.message || String(error);
    if (/permission|activeTab|all_urls/i.test(text)) {
      return 'Backup capture not allowed from the button, try the keyboard shortcut';
    }
    if (/Extension context invalidated/i.test(text)) {
      return 'YT Snap was reloaded, refresh this tab';
    }
    return text;
  }

  // ---------- Toast ----------

  let toastElement = null;
  let toastTimers = [];

  function toast(text, kind = 'ok') {
    if (!toastElement) {
      toastElement = document.createElement('div');
      toastElement.className = 'ytsnap-toast';
    }
    // In fullscreen only the fullscreen element is visible, so put the toast inside it.
    (document.fullscreenElement || document.body).appendChild(toastElement);

    toastTimers.forEach(clearTimeout);
    toastElement.textContent = text;
    toastElement.dataset.kind = kind;
    toastElement.classList.remove('ytsnap-toast-hide');
    toastElement.classList.add('ytsnap-toast-show');
    toastTimers = [
      setTimeout(() => toastElement.classList.add('ytsnap-toast-hide'), TOAST_MS),
      setTimeout(() => toastElement.classList.remove('ytsnap-toast-show', 'ytsnap-toast-hide'), TOAST_MS + 400)
    ];
  }

  // ---------- Camera button in the player controls ----------

  function addPlayerButton() {
    if (!isCurrentCopy()) return;
    // The 2025+ player splits the right-hand buttons into groups; older layouts don't.
    const controls = document.querySelector('#movie_player .ytp-right-controls-left') ||
      document.querySelector('#movie_player .ytp-right-controls');
    if (!controls) return;
    // Keep our own button; replace one that belongs to another copy of this script.
    const existing = document.querySelector('#movie_player .ytsnap-button');
    if (existing?.dataset.ytsnapCopy === COPY_ID) return;
    existing?.remove();

    const button = document.createElement('button');
    button.className = 'ytp-button ytsnap-button';
    button.dataset.ytsnapCopy = COPY_ID;
    button.title = 'Save screenshot (YT Snap)';
    button.setAttribute('aria-label', 'Save screenshot');
    button.appendChild(cameraIcon());
    button.addEventListener('click', event => {
      event.stopPropagation(); // don't let the player treat it as a click on the video
      capture();
    });
    controls.prepend(button);
  }

  // Built with DOM calls instead of innerHTML: YouTube blocks innerHTML ("Trusted Types").
  function cameraIcon() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '24');
    svg.setAttribute('height', '24');
    const body = document.createElementNS(ns, 'path');
    body.setAttribute('d', 'M9 4 7.2 6H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-3.2L15 4H9zm3 4.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9zm0 2a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z');
    body.setAttribute('fill', 'currentColor');
    body.setAttribute('fill-rule', 'evenodd');
    svg.appendChild(body);
    return svg;
  }

  // A button left behind by an older copy of this script (before an extension reload) no longer
  // works, so replace it with ours.
  document.querySelectorAll('.ytsnap-button').forEach(button => button.remove());

  // The player is created (and sometimes rebuilt) after the page loads, so keep checking.
  addPlayerButton();
  document.addEventListener('yt-navigate-finish', addPlayerButton);
  setInterval(addPlayerButton, 2000);
})();

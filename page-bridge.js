// Runs inside YouTube's own page context ("MAIN world"), not the extension's private one.
// Only here can we call the YouTube player's own functions, like getVideoData(), which always
// reports the video that is playing right now (the URL and page title can lag behind).
// content.js marks the player it wants with data-ytsnap-target, fires 'ytsnap:get-video-data',
// and we answer with 'ytsnap:video-data'.

// This page context survives extension reloads, so only listen once even if injected again.
if (!window.__ytsnapBridge) {
  window.__ytsnapBridge = true;
  document.addEventListener('ytsnap:get-video-data', answerVideoData);
}

function answerVideoData() {
  let answer = null;
  try {
    const player = document.querySelector('[data-ytsnap-target]');
    const data = player && typeof player.getVideoData === 'function' ? player.getVideoData() : null;
    if (data && data.video_id) {
      answer = { videoId: data.video_id, title: data.title || '' };
    }
  } catch (error) {
    answer = null;
  }
  document.dispatchEvent(new CustomEvent('ytsnap:video-data', { detail: JSON.stringify(answer) }));
}

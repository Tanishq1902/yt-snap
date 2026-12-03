# YT Snap

A personal Chrome/Brave extension (Manifest V3) for taking screenshots of YouTube videos while learning.
Press a hotkey (or the camera button in the player) on a YouTube video and it saves the current frame
(video pixels only, no player controls or cursor) along with the video title, link, and timestamp.
A gallery page inside the extension will show the screenshots grouped by video and export them.

## Status

- **Built:** capture (hotkey + player button), ad skipping, duplicate guard, canvas capture with screen-capture
  fallback, IndexedDB storage, toast messages, toolbar popup, auto-injection into already-open YouTube tabs,
  gallery (video list, grid, notes, viewer, delete), copy image / copy all, PDF export, ZIP export.
- **Not built yet:** backup/restore, Send to OneNote (see "Planned" below).
- The owner uses **Brave** and changed the shortcut to **Alt+C** (Alt+Shift+S was taken). Never hard-code the
  shortcut in messages; read it with `chrome.commands.getAll()`.

## Constraints

- Loaded as an **unpacked extension** from `chrome://extensions` (Developer mode). It is not published to the Web Store.
- **Fully offline**: no server, no network calls, no CDN scripts. Any library must be copied into the repo (`lib/`).
  (The only planned exception is the optional OneNote feature, see below.)
- **Plain HTML/CSS/JavaScript.** No build step, no npm, no frameworks, no TypeScript. Edit a file, then click
  "Reload" on the extension card.
- The owner is not a professional developer. Keep the code small, readable, and commented where it helps.
  Explain changes in plain language.

## Folder layout

```
yt-snap/
  manifest.json      Extension config: permissions, hotkey, popup, which scripts run on YouTube
  background.js      Service worker: hotkey -> tells the tab to capture; saves shots to the database;
                     takes the fallback screen capture (chrome.tabs.captureVisibleTab)
  content.js         Runs on youtube.com (isolated world): finds the video, grabs the frame, collects
                     title/ID/time, skips ads, adds the camera button, shows toasts
  content.css        Styles for the camera button, the toast, and hiding player UI during fallback capture
  page-bridge.js     Runs in YouTube's page context (MAIN world) to call the player's getVideoData()
  db.js              IndexedDB helper (ES module), used by background.js, the popup and the gallery
  popup/             Toolbar popup: shots for the current video, total, shortcut, "Open Gallery"
  gallery/
    gallery.html     Page layout; loads ../lib/*.js as classic scripts, then gallery.js as a module
    gallery.css      Light/dark styles, sidebar + grid, lightbox
    gallery.js       Video list, cards, note auto-save, delete, lightbox, live refresh, button wiring
    export.js        Copy image / copy all (clipboard), PDF (jsPDF), ZIP (JSZip), file-name helpers
  lib/               jsPDF 2.5.2 and JSZip 3.10.1, copied in (see lib/README.md for source + SHA-256)
  icons/             icon16/48/128.png (generated: red rounded square with a white camera)
```

## Getting content.js into tabs

Chrome only injects manifest content scripts into pages loaded *after* the extension is installed/reloaded.
So `background.js` has `ensureContentScript(tabId)`: it sends `{type:'ping'}`, and if nothing answers it injects
`content.css`, `page-bridge.js` (MAIN world) and `content.js` with `chrome.scripting`. It runs on install/update for
every open YouTube tab, before each hotkey capture, and when the popup opens (popup sends
`{type:'ensure-content-script', tabId}`). Because of this:
- `content.js` is wrapped in an IIFE (re-injection must not clash with the old copy's top-level names) and removes
  stale `.ytsnap-button`s from an older copy on start.
- Two live copies of `content.js` can end up in one tab (e.g. injected while the page is still loading, then
  Chrome adds the manifest copy at `document_idle`). Both would capture on one press, and the second copy's
  "Already saved" toast would hide the first one's "Saved". So each copy writes a random id to
  `document.documentElement.dataset.ytsnapCopy`; only the copy whose id is still there answers messages,
  captures, and owns the camera button (`button.dataset.ytsnapCopy`).
- `page-bridge.js` guards with `window.__ytsnapBridge` (the page's MAIN world outlives extension reloads).
- The popup falls back to the tab's URL/title if the content script still can't be reached.

## How a capture works

1. Trigger: hotkey (`commands.capture-frame` in `manifest.json`, suggested `Alt+Shift+S`; changeable at
   `chrome://extensions/shortcuts`) -> `background.js` sends `{type:'capture'}` to the tab. Or the camera button
   that `content.js` adds to `#movie_player .ytp-right-controls-left` (2025+ "delhi" player) or
   `.ytp-right-controls` (older layout), re-checked every 2 s and on `yt-navigate-finish` because YouTube
   rebuilds the player.
2. `content.js` ignores presses while a capture is still running (`busy`).
3. Picks the main `<video>`: the largest one visible on screen, ignoring home-page hover previews.
4. **Ads:** if the player (`.html5-video-player`) has class `ad-showing` (or `ad-interrupting`), it shows
   "Ad playing, not saved" and stops.
5. **Current video info:** YouTube is a single-page app, so the URL and page title can lag behind the video.
   `content.js` marks the player with `data-ytsnap-target`, fires the DOM event `ytsnap:get-video-data`, and
   `page-bridge.js` answers synchronously with `ytsnap:video-data` (JSON string: `{videoId, title}` from
   `player.getVideoData()`). Backups: video ID from the URL (`?v=`, `/shorts/`, `/live/`), title from the watch
   page `h1` only if `ytd-watch-flexy[video-id]` matches, else `document.title`. Time = `video.currentTime`, all
   read at the moment of the press.
6. **Frame, normal path:** draw the `<video>` onto a canvas at `videoWidth` x `videoHeight`, encode JPEG (0.92).
7. **Frame, fallback:** if the canvas is tainted (`toDataURL` throws) or the frame is all black, `content.js`
   adds `ytsnap-capturing` (hides controls, captions, toast), waits for a repaint, asks `background.js` for
   `chrome.tabs.captureVisibleTab`, then crops the screenshot to the video's on-screen rectangle (letterboxing and
   page zoom/DPI accounted for). If that is black too: "Frame is black ..., not saved".
8. Sends `{type:'save-shot', shot}` to `background.js`, which turns the data URL into a Blob and calls
   `addShotUnlessDuplicate`. After a save it broadcasts `{type:'shots-changed', videoId}` so an open gallery
   refreshes.
9. **Duplicate guard** (in one IndexedDB transaction, so two fast presses can't both pass): skip if the same
   video already has a shot with `timeSec` within 1 s, or captured within the last 1000 ms.
10. Toast (2 s, then fades): `📸 Saved at 12:34 (7 shots)`, `Already saved at 12:34, skipped`, or an error.
    In fullscreen the toast is appended to `document.fullscreenElement`.

If the hotkey is pressed on a tab without the content script, the toolbar icon shows a red `!` badge for 3 s.

## Storage

- **IndexedDB** in the extension's origin (`chrome-extension://<id>`), database `ytsnap` (version 1), object store
  `shots` (`keyPath: 'id'`, auto-increment), indexes `videoId` and `capturedAt`.
- Content scripts run in youtube.com's origin, so they **must not** open IndexedDB; they message `background.js`.
- `chrome.runtime.sendMessage` only carries JSON, so images travel as data URL strings.
- `unlimitedStorage` removes the normal storage cap. Not `chrome.storage` (size limits, no Blobs).

Shot record:

```js
{
  id,            // auto-increment key
  videoId,       // "dQw4w9WgXcQ" (indexed, used for grouping)
  videoTitle,
  videoUrl,      // https://www.youtube.com/watch?v=ID&t=123s
  timeSec,       // number, e.g. 123.4
  timeText,      // "02:03" or "1:02:03"
  capturedAt,    // Date.now() at the moment of the press (indexed)
  width, height, // image size in pixels
  source,        // "video" (canvas) or "screenshot" (fallback)
  image,         // Blob, image/jpeg
  note           // string, "" when saved; edited later in the gallery
}
```

## Permissions (keep this list minimal)

- `unlimitedStorage`: store many screenshots.
- `activeTab`: allows `captureVisibleTab` after the user presses the hotkey or opens the popup.
- `scripting`: inject content.js into YouTube tabs that were open before install/reload.
- `host_permissions: https://www.youtube.com/*`: same site the content scripts already run on (no extra install
  warning); needed for `scripting` and `tabs.query({url})`, lets the popup read the tab URL, and may allow the
  fallback capture from the in-page button.
- `commands` (manifest key, not a permission): the hotkey.
- No `tabs`, `<all_urls>`, `downloads`, `clipboardWrite`, or network permissions. Downloads use `<a download>`;
  clipboard writes happen inside a click.

## Code gotchas

- **Never use `innerHTML` in `content.js`.** YouTube enforces Trusted Types; build elements with DOM calls
  (`createElement`, `createElementNS` for SVG, `textContent`).
- Extension pages (popup, gallery) can't run inline `<script>`; use separate `.js` files (`type="module"`).
- Content scripts don't get injected into tabs that were open before the extension was installed/reloaded.
  After a reload the old script's `chrome.runtime` calls fail with "Extension context invalidated"; the toast says
  to refresh the tab.

## Gallery (`gallery/`)

- Opened from the popup as `gallery/gallery.html?video=<id>` (preselects the current video).
- **Sidebar:** videos newest first (by latest `capturedAt`), first shot as thumbnail, title, shot count, date.
  Footer: "All videos as ZIP".
- **Main:** sticky header (title, link, Copy all, PDF layout select + "Clickable links" checkbox + Export PDF,
  Download ZIP, Delete all), then a
  grid of cards sorted by `timeSec`. Card: thumbnail (click = lightbox), time link (`videoUrl`), Copy, Delete
  (first click arms "Sure?", second click within 3 s deletes), note textarea.
- **Notes** auto-save 600 ms after typing stops, and on blur / switching video / `pagehide`. The in-memory shot's
  `note` updates on every keystroke so the lightbox and exports always see the latest text.
- **Live refresh:** on `shots-changed` it reloads, but waits until you leave a note box if you're typing.
- **Lightbox:** ← / → move, Esc or a click on the background closes.
- **Delete all:** native `confirm()` dialog.
- The PDF layout choice and the "Clickable links" checkbox are remembered in `localStorage` (`pdfPerPage`,
  `pdfLinks` = `on`/`off`; convenience only).

## Exports (`gallery/export.js`)

- **Copy image:** JPEG -> PNG (the clipboard only takes PNG). `ClipboardItem` gets a *promise* of the PNG so
  `clipboard.write` starts within the click (user activation).
- **Copy all:** the clipboard holds one image, so all shots are stacked into one tall PNG (title, link, each image
  with its time + note), max width 1280 px, shrunk until it's under 30,000 px tall.
- **PDF (jsPDF):** layouts in `PDF_LAYOUTS`: **2 per page = A4 portrait, two images stacked top/bottom
  (default, the owner's favourite)**, 4 per page = A4 landscape 2x2, 6 per page = A4 landscape 3x2. Page 1
  header: title (2 lines max), video link, count, export date; later pages: small title. "Page n of m" bottom
  right. Each cell: image (keeps its aspect ratio, thin border; a link to `videoUrl` only if links are on, see below) and the note
  under it (wrapped, cut with "..."). **No timestamp is printed under images** (the owner doesn't want them).
  - **Links are OFF by default** (the owner found clicking an image and landing on YouTube annoying). Only when
    "Clickable links" is ticked does `exportPdf(video, layout, { links: true })` add `doc.link` areas: each image
    -> `videoUrl`, and the address on page 1 -> the video. With links off, the address is still printed (grey,
    not blue) and the PDF has no link annotations at all.
  Space for notes is only reserved if the video has at least one note. File: `<title>.pdf` (no date).
  - **Borderless layouts** (`BORDERLESS_LAYOUTS`): "Full, no borders" 1 per page (297 mm wide) and 2 per page
    (210 mm wide, images touching). Each page is cut to exactly the size of its images, so pages are not A4. No
    title, margins, page numbers or notes (the owner's choice); jsPDF swaps
    custom page dimensions if `orientation` doesn't match the page's real shape, so it is always passed.
    With "Clickable links" ticked, each image is a link to `videoUrl`; otherwise no links.
  - jsPDF's built-in Helvetica only covers Latin-1. Text with anything else (Telugu, Hindi, emoji, ✓) is drawn
    on a canvas with system fonts and added as a PNG (`addImage(..., 'FAST')` compression, otherwise ~1 MB per
    line). Smart quotes and dashes are converted to plain ones first so normal English text stays real text.
- **ZIP (JSZip):** `<title>.zip` for one video (images at the root), `YT Snap - all videos.zip` for all (one
  folder per video); no dates in the ZIP names. Images inside are named `<title> - mm-ss.jpg` (the time keeps
  names unique), plus `notes.txt` (CRLF) with times, links and notes. `compression: 'STORE'` (JPEGs are
  already compressed). Non-ASCII names get the ZIP UTF-8 flag, so Windows shows them correctly.
- File names: `safeFileName()` strips `\ / : * ? " < > |` and control characters, max 80 characters.

## Planned (not built yet)

- **Backup and restore:** export everything (all records, images as base64) into one file, and import it back,
  skipping records that already exist (same `videoId` + `timeSec` + `capturedAt`). Needed because removing the
  extension deletes the database.
- **Send to OneNote (future, stub only):** via Microsoft Graph with a personal Microsoft account. Would need
  network access and sign-in (`chrome.identity.launchWebAuthFlow`, the `identity` permission, an Azure app
  registration). This breaks "fully offline", so keep it opt-in and only stub the button/function for now.

## Known limitations

- **DRM-protected videos** (rented/bought movies, some premium content) give black frames; nothing is saved.
  Genuinely all-black frames (fade to black) are also refused.
- Image quality = the quality YouTube is streaming. At 360p you get a 360p screenshot.
- Only `www.youtube.com`, not YouTube videos embedded on other sites, not `m.youtube.com`.
- Captions are never in the screenshot (the canvas path draws only the video; the fallback hides them).
- The fallback only captures what's visible on screen, so the video must be on screen; its resolution is the
  on-screen size, not the video's real resolution.
- The fallback from the **in-page button** may be refused by Chrome (`captureVisibleTab` officially needs
  `activeTab` or `<all_urls>`); the toast then says to use the hotkey. Normal captures are unaffected.
- No camera button on Shorts (different player UI); the hotkey works there.
- Live streams: `timeSec` is the player's position, which may not match a useful `&t=` link.
- Data lives only in this browser profile. **Removing the extension deletes all screenshots.** Reloading it does
  not. Export/backup anything important.
- In Incognito it only works if "Allow in Incognito" is turned on for the extension.

## Testing

No automated tests. Manual check after changes:
1. Reload the extension at `chrome://extensions` (open YouTube tabs get the new content script automatically,
   but a refresh is the surest way to drop the old copy).
2. Open a YouTube video.
3. Hotkey and camera button on: a playing video, a paused video, fullscreen, theater mode, a Shorts video.
4. During an ad: toast "Ad playing, not saved".
5. Press twice quickly, and twice while paused: second one says "Already saved ..., skipped".
6. Click a video in the sidebar (no page reload), capture, open the popup: title and count are for the NEW video.
7. Popup on a non-YouTube tab: "Open a YouTube video ...". "Open Gallery" opens the gallery on the current video.
8. Gallery: switch videos, lightbox arrows/Esc, type a note then reload the page (note kept), copy one and paste
   into OneNote, Copy all, PDF 2, 4 and 6 per page, both "Full, no borders" PDFs (clicking an image does nothing; tick
   "Clickable links" and export again: now it opens YouTube), ZIP, All videos ZIP, Delete (twice), Delete all.
9. Gallery code can also be tested outside the extension: serve the folder over http, define a fake
   `window.chrome` (`runtime.onMessage.addListener`, `commands.getAll`) before `gallery.js` loads, and seed
   IndexedDB through `db.js` from a page on the same origin. The clipboard needs a focused window.
10. Errors: service worker console ("Inspect views: service worker" on the extension card), the YouTube tab's
   DevTools console (messages start with `[YT Snap]`), and right-click the popup -> Inspect.
11. Look at the data: on the extension card open the service worker console -> Application tab -> IndexedDB ->
   `ytsnap` -> `shots`.

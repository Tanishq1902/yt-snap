<div align="center">

<img src="icons/icon128.png" width="96" height="96" alt="YT Snap icon">

# YT Snap

**Screenshot YouTube videos while you learn.**

Press one key and YT Snap saves the current video frame (just the video, no player controls or cursor)
together with the video title, a link back to that exact moment, and the timestamp.
Add notes, then export everything as a PDF or ZIP, or paste it into OneNote.

![Manifest V3](https://img.shields.io/badge/Manifest-V3-1a73e8)
![version](https://img.shields.io/badge/version-0.1.0-informational)
![license](https://img.shields.io/badge/license-MIT-green)
![build step](https://img.shields.io/badge/build%20step-none-brightgreen)
![dependencies](https://img.shields.io/badge/npm%20dependencies-0-brightgreen)
![network requests](https://img.shields.io/badge/network%20requests-0-brightgreen)

[Install](#-install-30-seconds) · [How to use](#-how-to-use) · [Exports](#-exports) · [How it works](#-how-it-works-the-short-version) · [Privacy](#-privacy-and-permissions) · [Limitations](#%EF%B8%8F-known-limitations)

<br>

<img src="docs/demo.gif" width="860" alt="Pressing the shortcut on a video saves the frame and shows a 'Saved at 07:11' message">

**[▶ Watch the full 1-minute walkthrough (MP4)](docs/demo.mp4)**

<sub>The walkthrough and screenshots use made-up lecture slides as demo videos. The popup, gallery and PDF are the real extension pages.</sub>

</div>

---

## 🤔 The problem

You are learning from a YouTube video: a lecture, a coding tutorial, a language lesson. You want to keep a slide or a diagram.

- **Print Screen** grabs the whole screen: the player controls, the progress bar, your cursor, other windows.
- You then crop it by hand, and you lose **which video** it came from and **at what time**.
- A week later you have 40 random images called `Screenshot (213).png` and no idea where they belong.

**YT Snap** saves only the video picture, labels it with the video title and timestamp, and files it under that video.
When you are done, you get one tidy PDF of the whole lesson, with your notes under each image.

## ✨ Features

<table>
<tr>
<td width="50%" valign="top">

⌨️ **One key.** `Alt+Shift+S` (you can change it), or the 📷 camera button inside the YouTube player.

🖼️ **Only the video.** Full video resolution, no controls, captions, cursor or progress bar.

🔗 **Never lose the source.** Every shot keeps the title, the link and the exact time (`&t=431s`).

🚫 **No junk.** Ads are detected and skipped. Pressing twice on the same moment does not save a duplicate.

🌙 **Works everywhere on the page.** Normal, theater, fullscreen, and Shorts (hotkey).

</td>
<td width="50%" valign="top">

🗂️ **Gallery.** Shots grouped by video, newest first, with a full-size viewer (← → to move).

📝 **Notes.** Type a note under any shot. It saves by itself.

📄 **PDF export.** 2, 4 or 6 per page, or borderless full-size pages. Notes included.

📦 **ZIP export.** One video or all videos, with a `notes.txt` of times, links and notes.

📋 **Copy to OneNote.** Copy one image, or all shots of a video stacked into one tall image.

</td>
</tr>
</table>

🔒 **100% offline.** No account, no server, no analytics. Your screenshots never leave your browser.

## 📸 What it looks like

<table>
<tr>
<td align="center" width="70%"><img src="docs/images/gallery-dark.png" alt="Gallery with five screenshots of a Python lesson, each with a time and a note"><br><sub><b>Gallery:</b> videos on the left, shots sorted by time, a note under each</sub></td>
<td align="center" width="30%"><img src="docs/images/popup.png" alt="Toolbar popup showing 5 shots of this video and an Open Gallery button"><br><sub><b>Toolbar popup:</b> shots of the current video, total, shortcut</sub></td>
</tr>
<tr>
<td align="center"><img src="docs/images/lightbox.png" alt="A screenshot opened full size with its time and note"><br><sub><b>Viewer:</b> click a shot to see it full size</sub></td>
<td align="center"><img src="docs/images/pdf-export.png" alt="Page 1 of an exported PDF with two screenshots stacked and their notes"><br><sub><b>PDF export:</b> 2 per page with notes</sub></td>
</tr>
</table>

<details>
<summary>🌗 Light theme and non-English titles</summary>
<br>

The gallery follows your system's light/dark setting. Telugu, Hindi and other scripts work in titles, notes, file names and PDFs.

<img src="docs/images/gallery-light.png" alt="Gallery in light theme">
<img src="docs/images/gallery-telugu.png" alt="Gallery showing a video with a Telugu title and Telugu notes">

</details>

## 🚀 Install (30 seconds)

YT Snap is not on the Chrome Web Store. You load it "unpacked", which takes four clicks.

**1. Get the code.** Either clone it:

```bash
git clone https://github.com/Tanishq1902/yt-snap.git
```

...or click the green **Code** button above → **Download ZIP**, then unzip it.

**2. Load it into your browser.**

1. Open `chrome://extensions` (or `brave://extensions`, `edge://extensions`).
2. Turn on **Developer mode** (top-right switch).
3. Click **Load unpacked** and pick the folder that contains `manifest.json`.
4. Pin it: puzzle-piece icon 🧩 → 📌 next to **YT Snap**.

> [!TIP]
> No npm, no build, no account. Made and used daily in **Brave**; it should work in any Chromium browser with Manifest V3 (Chrome, Edge, Opera, Vivaldi...).

YouTube tabs that were already open get YT Snap automatically. If a tab does not respond, refresh it once.

## 📖 How to use

1. **Open a YouTube video** on `www.youtube.com`.
2. **Save a frame:** press `Alt+Shift+S`, or click the 📷 camera button in the player's bottom-right controls.
   A message confirms it: `📸 Saved at 07:11 (4 shots)`.
3. **Check your count:** click the YT Snap toolbar icon. It shows how many shots this video has.
4. **Open the gallery:** click **Open Gallery** in the popup. It opens on the video you are watching.
5. **Add notes, then export:** type under any shot, then use **Export PDF**, **Download ZIP**, **Copy** or **Copy all**.

### Messages you might see

| Message | What it means |
| --- | --- |
| `📸 Saved at 07:11 (4 shots)` | Saved. This video now has 4 shots. |
| `Already saved at 07:11, skipped` | You already have a shot within 1 second of this moment. |
| `Ad playing, not saved` | An ad is showing. Wait for the video. |
| `Frame is black (protected video or a dark scene), not saved` | The video is DRM-protected (rented movies) or the frame is fully black. |
| Red `!` on the toolbar icon | The page wasn't ready. Refresh the YouTube tab and try again. |

### ⌨️ Change the shortcut

Open `chrome://extensions/shortcuts` (or `brave://extensions/shortcuts`), find **YT Snap**, and set any key you like.
The popup has a **change** link that opens this page. If `Alt+Shift+S` is already taken on your system, `Alt+C` works well.

## 📤 Exports

| Button | What you get |
| --- | --- |
| **Copy** (on a shot) | That image on your clipboard. Paste it into OneNote, Word, Docs, chat... with `Ctrl+V`. |
| **Copy all** | All shots of the video stacked into one tall image (title, link, each shot with its time and note). |
| **Export PDF** | `<video title>.pdf`. Layouts: **2 per page** (A4, stacked; the default), **4** or **6 per page** (A4 landscape), or **Full, no borders** (1 or 2 per page, pages cut exactly to the images). |
| **Clickable links** (checkbox) | Off by default. When ticked, clicking an image in the PDF opens the video at that moment. |
| **Download ZIP** | `<video title>.zip` with images named `<title> - 07-11.jpg` and a `notes.txt`. |
| **All videos as ZIP** | Everything, one folder per video. |

Text in any language works in PDFs: anything outside basic Latin (Telugu, Hindi, emoji) is drawn with your system fonts.

## 🧠 How it works (the short version)

Instead of taking a screenshot of your screen, YT Snap **reads the picture straight from the video element**:

1. **The shortcut reaches the YouTube tab.** The extension's background script tells the page script to capture.
2. **The page script finds the main video** (the largest one on screen) and asks YouTube's player which video is playing, so the title is right even after you click to another video without a page reload.
3. **It draws the current frame onto a canvas** at the video's real resolution and saves it as a JPEG.
   If the browser blocks that, it falls back to a screen capture with the player controls hidden for a moment, cropped to the video.
4. **The background script stores it** in an IndexedDB database inside the extension, unless the same moment is already saved.
5. **An open gallery refreshes itself** when a new shot arrives.

```mermaid
flowchart LR
    K["Alt+Shift+S<br>or 📷 button"] --> BG["background.js<br>(service worker)"]
    BG -->|capture| CS["content.js<br>on youtube.com"]
    CS <-->|video id + title| PB["page-bridge.js<br>(YouTube page context)"]
    CS -->|frame + title + time| BG
    BG --> DB[("IndexedDB<br>inside the extension")]
    DB --> P["Toolbar popup"]
    DB --> G["Gallery<br>notes · PDF · ZIP · copy"]
```

<details>
<summary>🗂️ Project layout</summary>

```
yt-snap/
  manifest.json      Extension config: permissions, shortcut, popup, scripts that run on YouTube
  background.js      Service worker: shortcut -> capture; saves shots; fallback screen capture
  content.js         Runs on youtube.com: finds the video, grabs the frame, skips ads, camera button, messages
  content.css        Camera button, message toast, hiding player UI during the fallback capture
  page-bridge.js     Runs in YouTube's page context to ask the player which video is playing
  db.js              Small IndexedDB helper used by the background script, popup and gallery
  popup/             Toolbar popup
  gallery/           Gallery page, notes, viewer, and export.js (copy, PDF, ZIP)
  lib/               jsPDF and JSZip, copied in so nothing loads from the internet
  icons/             Extension icons
  docs/              README images and the walkthrough video
```

</details>

## 🔒 Privacy and permissions

YT Snap makes **no network requests**. There is no server, no account, no analytics, and no libraries loaded from the internet.

| Permission | Why it is needed |
| --- | --- |
| `https://www.youtube.com/*` | Run on YouTube pages (the only site it touches). |
| `activeTab` | Take the fallback screen capture after you press the shortcut. |
| `scripting` | Add YT Snap to YouTube tabs that were open before you installed it. |
| `unlimitedStorage` | Keep many screenshots without hitting the browser's normal storage cap. |

It does **not** ask for access to all sites, your tabs list, downloads, or the clipboard in the background. Copying only happens when you click a Copy button.

## 💾 Where your screenshots live

Shots are stored in your browser profile, inside the extension (IndexedDB). That means:

> [!WARNING]
> **Removing the extension deletes all your screenshots.** Reloading or updating it does not.
> Export a ZIP or PDF of anything important before you remove it.

- They are not synced to other devices or other browser profiles.
- In Incognito it only works if you turn on **Allow in Incognito** for YT Snap.

## ⚠️ Known limitations

- **DRM-protected videos** (rented or bought movies, some premium content) give black frames, so nothing is saved.
- **Quality = what YouTube is streaming.** At 360p you get a 360p screenshot. Raise the video quality first for sharp slides.
- Only `www.youtube.com`: not `m.youtube.com`, and not YouTube videos embedded on other sites.
- Captions are never in the screenshot.
- No camera button on **Shorts** (different player). The shortcut works there.
- If the fallback screen capture is needed, the video must be visible on screen, and the image is the on-screen size.

## 🛠️ Development

Plain HTML, CSS and JavaScript. **No build step, no npm, no framework.**

1. Edit a file.
2. Click **Reload** (⟳) on the YT Snap card at `chrome://extensions`.
3. Refresh your YouTube tab.

Where to look when something breaks:

| What | Where |
| --- | --- |
| Background errors | `chrome://extensions` → YT Snap → **Inspect views: service worker** |
| Page errors | DevTools console on the YouTube tab (messages start with `[YT Snap]`) |
| Popup errors | Right-click the popup → **Inspect** |
| Stored data | Service worker DevTools → **Application** → **IndexedDB** → `ytsnap` → `shots` |

There are no automated tests. The manual checklist and code notes are in [`CLAUDE.md`](CLAUDE.md).

## 🗺️ Roadmap

- [ ] **Backup and restore:** export everything into one file and import it back (so removing the extension is safe).
- [ ] **Send to OneNote** (optional, opt-in): would need a Microsoft sign-in, so it stays off by default to keep YT Snap offline.

## 🙏 Credits

- [jsPDF](https://github.com/parallax/jsPDF) 2.5.2 (MIT) for PDF export.
- [JSZip](https://github.com/Stuk/jszip) 3.10.1 (MIT) for ZIP export.

Both are bundled in [`lib/`](lib/README.md) with their versions and SHA-256 checksums.

## 📄 License

Released under the [MIT License](LICENSE).

YT Snap is a personal study tool. It is not affiliated with or endorsed by YouTube or Google.
Please respect creators' rights: keep your screenshots for your own learning.

## 👋 Author

Built by [@Tanishq1902](https://github.com/Tanishq1902) while learning from YouTube, with help from Claude.

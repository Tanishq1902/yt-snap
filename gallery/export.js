// Export helpers for the gallery: copy to clipboard, PDF (jsPDF) and ZIP (JSZip).
// Both libraries are loaded by gallery.html from ../lib/, so no internet is needed.

// ---------- Clipboard ----------

// Copies one screenshot. The clipboard only takes PNG images, so the JPEG is converted.
// The clipboard write must start during the click, so it gets a *promise* of the PNG instead of
// waiting for the conversion first.
export function copyImage(jpegBlob) {
  return navigator.clipboard.write([new ClipboardItem({ 'image/png': toPng(jpegBlob) })]);
}

// The clipboard can hold only one image, so "Copy all" stacks every screenshot of the video
// (with its time and note under it) into one tall image.
export function copyAllImages(video) {
  return navigator.clipboard.write([new ClipboardItem({ 'image/png': makeContactSheet(video) })]);
}

async function toPng(blob) {
  const bitmap = await createImageBitmap(blob);
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  canvas.getContext('2d').drawImage(bitmap, 0, 0);
  bitmap.close();
  return canvas.convertToBlob({ type: 'image/png' });
}

const SHEET_MAX_HEIGHT = 30000; // browsers refuse to make much taller images
const SHEET_FONT = '"Segoe UI", system-ui, Roboto, Arial, sans-serif';

async function makeContactSheet(video) {
  const measureCtx = new OffscreenCanvas(1, 1).getContext('2d');
  let width = Math.min(1280, Math.max(...video.shots.map(s => s.width)));
  let layout = layoutSheet(video, width, measureCtx);
  while (layout.height > SHEET_MAX_HEIGHT && width > 320) {
    width = Math.floor(width * 0.8);
    layout = layoutSheet(video, width, measureCtx);
  }

  const canvas = new OffscreenCanvas(width, Math.ceil(layout.height));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textBaseline = 'top';

  for (const item of layout.items) {
    if (item.text) {
      ctx.font = item.font;
      ctx.fillStyle = item.color;
      ctx.fillText(item.text, item.x, item.y);
    } else {
      const bitmap = await createImageBitmap(item.shot.image); // one at a time, to save memory
      ctx.drawImage(bitmap, item.x, item.y, item.w, item.h);
      bitmap.close();
    }
  }
  return canvas.convertToBlob({ type: 'image/png' });
}

// Works out where every title line, image and caption goes, and the total height.
function layoutSheet(video, width, ctx) {
  const pad = 24;
  const inner = width - pad * 2;
  const items = [];
  let y = pad;
  const addLines = (text, size, weight, color, gapAfter) => {
    const font = `${weight} ${size}px ${SHEET_FONT}`;
    ctx.font = font;
    for (const line of wrapText(text, inner, s => ctx.measureText(s).width)) {
      items.push({ text: line, font, color, x: pad, y });
      y += size * 1.35;
    }
    y += gapAfter;
  };

  addLines(video.title, 24, 700, '#111', 2);
  addLines(video.url, 15, 400, '#1a73e8', 12);
  for (const shot of video.shots) {
    const h = Math.round(inner * shot.height / shot.width);
    items.push({ shot, x: pad, y, w: inner, h });
    y += h + 8;
    addLines(shot.timeText, 18, 700, '#1a73e8', 0);
    if (shot.note?.trim()) addLines(shot.note.trim(), 17, 400, '#222', 0);
    y += 22;
  }
  return { items, height: y + pad - 22 };
}

// ---------- PDF ----------

const MM_PER_PT = 0.3528;
// The PDF's built-in font only has Western European letters. Text with anything else (Telugu,
// Hindi, emoji...) is drawn as a small picture instead, so it still shows correctly.
const BUILT_IN_FONT_OK = /^[\n\x20-\x7e\xa0-\xff]*$/;

// Page layouts offered in the gallery's "per page" menu.
const PDF_LAYOUTS = {
  2: { orientation: 'portrait', cols: 1, rows: 2 },  // two images stacked top and bottom
  4: { orientation: 'landscape', cols: 2, rows: 2 },
  6: { orientation: 'landscape', cols: 3, rows: 2 }
};

// Layouts with no white space at all: no title, margins, page numbers or notes.
// Each page is cut to exactly the size of its images. pageW is only the page's width in mm;
// the height is worked out from the images.
const BORDERLESS_LAYOUTS = {
  full: { perPage: 1, pageW: 297 },    // one image per page
  full2: { perPage: 2, pageW: 210 }    // two images touching each other
};

// `layout` is the value picked in the gallery's menu: "2", "4", "6", "full" or "full2".
// `links`: true only if "Clickable links" is ticked. Then clicking an image (or the video
// address on page 1) opens YouTube. Otherwise the PDF has no links at all, just pictures.
export async function exportPdf(video, layout, { links = false } = {}) {
  if (BORDERLESS_LAYOUTS[layout]) return exportBorderlessPdf(video, BORDERLESS_LAYOUTS[layout], links);

  const { jsPDF } = window.jspdf;
  const perPage = Number(layout);
  const { orientation, cols, rows } = PDF_LAYOUTS[perPage] || PDF_LAYOUTS[2];
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 12;
  const gap = 6;
  const headerH = 22;
  const cellW = (pageW - 2 * margin - gap * (cols - 1)) / cols;
  const cellH = (pageH - 2 * margin - headerH - gap * (rows - 1)) / rows;
  const pageCount = Math.ceil(video.shots.length / perPage);
  // Leave room under the images for notes only if this video has any.
  const noteSpace = video.shots.some(shot => shot.note?.trim()) ? 14 : 0;

  for (let i = 0; i < video.shots.length; i++) {
    const slot = i % perPage;
    const pageNumber = Math.floor(i / perPage) + 1;
    if (slot === 0) {
      if (i > 0) doc.addPage();
      drawPageHeader(doc, video, pageNumber, pageCount, { pageW, pageH, margin }, links);
    }
    const x = margin + (slot % cols) * (cellW + gap);
    const y = margin + headerH + Math.floor(slot / cols) * (cellH + gap);
    await drawShotCell(doc, video.shots[i], x, y, cellW, cellH, noteSpace, links);
  }

  download(doc.output('blob'), `${safeFileName(video.title)}.pdf`);
  return `PDF saved: ${video.shots.length} screenshots on ${pageCount} ${pageCount === 1 ? 'page' : 'pages'}`;
}

// Every image fills the full page width, and the page is exactly as tall as its images, so no
// white shows on any page, even for Shorts or a last page with only one image.
async function exportBorderlessPdf(video, { perPage, pageW }, links) {
  const { jsPDF } = window.jspdf;
  let doc = null;
  let pageCount = 0;

  for (let i = 0; i < video.shots.length; i += perPage) {
    const shots = video.shots.slice(i, i + perPage);
    const heights = shots.map(shot => pageW * shot.height / shot.width);
    const pageH = heights.reduce((sum, h) => sum + h, 0);
    // jsPDF swaps width and height if this doesn't match the page's real shape.
    const orientation = pageW > pageH ? 'landscape' : 'portrait';

    if (doc) doc.addPage([pageW, pageH], orientation);
    else doc = new jsPDF({ orientation, unit: 'mm', format: [pageW, pageH] });
    pageCount++;

    let y = 0;
    for (let s = 0; s < shots.length; s++) {
      const bytes = new Uint8Array(await shots[s].image.arrayBuffer());
      doc.addImage(bytes, 'JPEG', 0, y, pageW, heights[s]);
      // Only if "Clickable links" is ticked: click = open the video at that moment.
      if (links) doc.link(0, y, pageW, heights[s], { url: shots[s].videoUrl });
      y += heights[s];
    }
  }

  download(doc.output('blob'), `${safeFileName(video.title)}.pdf`);
  return `PDF saved: ${video.shots.length} screenshots on ${pageCount} ${pageCount === 1 ? 'page' : 'pages'}`;
}

function drawPageHeader(doc, video, pageNumber, pageCount, { pageW, pageH, margin }, links) {
  const width = pageW - 2 * margin;
  if (pageNumber === 1) {
    const titleH = drawText(doc, video.title, margin, margin, width, 15, 2, { bold: true });
    const linkY = margin + titleH + 1;
    // The address is always printed; it's blue and clickable only when links are on.
    setFont(doc, 9, false, links ? [26, 115, 232] : [110, 110, 110]);
    doc.text(video.url, margin, linkY, { baseline: 'top' });
    if (links) doc.link(margin, linkY, doc.getTextWidth(video.url), 4, { url: video.url });
    setFont(doc, 9, false, [110, 110, 110]);
    const count = `${video.shots.length} ${video.shots.length === 1 ? 'screenshot' : 'screenshots'}`;
    doc.text(`  ·  ${count}  ·  exported ${formatDate(Date.now())}`,
      margin + doc.getTextWidth(video.url) + 1, linkY, { baseline: 'top' });
  } else {
    drawText(doc, video.title, margin, margin, width, 9, 1, { color: [110, 110, 110] });
  }
  setFont(doc, 8, false, [140, 140, 140]);
  doc.text(`Page ${pageNumber} of ${pageCount}`, pageW - margin, pageH - 6, { align: 'right' });
}

// One screenshot (as large as fits, centred) with its note under it.
// No timestamp is printed. With links on, clicking the image opens the video at that moment.
async function drawShotCell(doc, shot, x, y, w, h, noteSpace, links) {
  const ratio = shot.width / shot.height;
  let imgW = w;
  let imgH = w / ratio;
  if (imgH > h - noteSpace) {
    imgH = h - noteSpace;
    imgW = imgH * ratio;
  }
  const imgX = x + (w - imgW) / 2;

  const bytes = new Uint8Array(await shot.image.arrayBuffer());
  doc.addImage(bytes, 'JPEG', imgX, y, imgW, imgH);
  doc.setDrawColor(210);
  doc.setLineWidth(0.2);
  doc.rect(imgX, y, imgW, imgH);
  if (links) doc.link(imgX, y, imgW, imgH, { url: shot.videoUrl });

  const note = shot.note?.trim();
  if (note) {
    const noteY = y + imgH + 2;
    const lineH = 9 * MM_PER_PT * 1.3;
    const maxLines = Math.floor((y + h - noteY) / lineH);
    drawText(doc, note, imgX, noteY, imgW, 9, maxLines, { color: [40, 40, 40] });
  }
}

// Writes wrapped text (at most maxLines, "..." if cut). Returns the height used in mm.
function drawText(doc, text, x, y, maxWidth, sizePt, maxLines, { bold = false, color = [20, 20, 20] } = {}) {
  if (!text || maxLines < 1) return 0;
  const lineH = sizePt * MM_PER_PT * 1.3;
  const clean = text
    .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-')
    .replace(/…/g, '...').replace(/\r/g, '');

  if (BUILT_IN_FONT_OK.test(clean)) {
    setFont(doc, sizePt, bold, color);
    const measure = s => doc.getTextWidth(s);
    const lines = limitLines(doc.splitTextToSize(clean, maxWidth), maxLines, maxWidth, measure);
    doc.text(lines, x, y, { baseline: 'top', lineHeightFactor: 1.3 });
    return lines.length * lineH;
  }

  // Draw the text on a canvas using the computer's own fonts, then put that picture in the PDF.
  const pxPerMm = 10;
  const fontPx = sizePt * MM_PER_PT * pxPerMm;
  const font = `${bold ? 700 : 400} ${fontPx}px ${SHEET_FONT}`;
  const measureCtx = document.createElement('canvas').getContext('2d');
  measureCtx.font = font;
  const widthPx = maxWidth * pxPerMm;
  const measure = s => measureCtx.measureText(s).width;
  const lines = limitLines(wrapText(clean, widthPx, measure), maxLines, widthPx, measure);

  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(widthPx);
  canvas.height = Math.ceil(lines.length * lineH * pxPerMm);
  const ctx = canvas.getContext('2d');
  ctx.font = font;
  ctx.fillStyle = `rgb(${color.join(',')})`;
  ctx.textBaseline = 'top';
  lines.forEach((line, i) => ctx.fillText(line, 0, i * lineH * pxPerMm));
  // 'FAST' compresses the picture; without it a single line of text can add almost 1 MB.
  doc.addImage(canvas.toDataURL('image/png'), 'PNG', x, y, maxWidth, lines.length * lineH, undefined, 'FAST');
  return lines.length * lineH;
}

function setFont(doc, sizePt, bold, color) {
  doc.setFont('helvetica', bold ? 'bold' : 'normal');
  doc.setFontSize(sizePt);
  doc.setTextColor(...color);
}

// ---------- ZIP ----------

// One video: its images in the ZIP. Several videos: one folder per video.
// Every video also gets notes.txt with the times, links and notes.
export async function exportZip(videoList) {
  const zip = new window.JSZip();
  const usedFolders = new Set();
  let imageCount = 0;

  for (const video of videoList) {
    const folder = videoList.length > 1 ? zip.folder(uniqueName(safeFileName(video.title), usedFolders)) : zip;
    const usedFiles = new Set();
    for (const shot of video.shots) {
      const name = uniqueName(`${safeFileName(video.title)} - ${shot.timeText.replace(/:/g, '-')}`, usedFiles);
      folder.file(`${name}.jpg`, shot.image);
      imageCount++;
    }
    folder.file('notes.txt', notesText(video));
  }

  // JPEGs are already compressed, so just store them (much faster).
  const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
  const fileName = videoList.length > 1
    ? 'YT Snap - all videos.zip'
    : `${safeFileName(videoList[0].title)}.zip`;
  download(blob, fileName);
  return `ZIP saved: ${imageCount} ${imageCount === 1 ? 'image' : 'images'}`;
}

function notesText(video) {
  const lines = [video.title, video.url, ''];
  for (const shot of video.shots) {
    lines.push(`${shot.timeText}  ${shot.videoUrl}`);
    if (shot.note?.trim()) lines.push(...shot.note.trim().split('\n').map(l => `    ${l}`));
    lines.push('');
  }
  return lines.join('\r\n'); // Windows line endings, so Notepad shows it nicely everywhere
}

function uniqueName(name, used) {
  let candidate = name;
  for (let n = 2; used.has(candidate.toLowerCase()); n++) candidate = `${name} (${n})`;
  used.add(candidate.toLowerCase());
  return candidate;
}

// ---------- Shared helpers ----------

// Splits text into lines that fit maxWidth. Keeps the user's own line breaks; breaks very long
// words letter by letter.
function wrapText(text, maxWidth, measure) {
  const lines = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(/(\s+)/)) {
      const attempt = line + word;
      if (measure(attempt) <= maxWidth || !line.trim()) {
        line = attempt;
      } else {
        lines.push(line.trimEnd());
        line = word.trimStart();
      }
      while (measure(line) > maxWidth && line.length > 1) {
        let cut = line.length - 1;
        while (cut > 1 && measure(line.slice(0, cut)) > maxWidth) cut--;
        lines.push(line.slice(0, cut));
        line = line.slice(cut);
      }
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

// Keeps at most maxLines lines; if text was cut, ends the last line with "...".
function limitLines(lines, maxLines, maxWidth, measure) {
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  let last = kept[maxLines - 1];
  while (last && measure(last + '...') > maxWidth) last = last.slice(0, -1);
  kept[maxLines - 1] = last.trimEnd() + '...';
  return kept;
}

function download(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// Removes characters Windows doesn't allow in file names and keeps names a sensible length.
export function safeFileName(text) {
  const cleaned = (text || 'YouTube video')
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
    .replace(/[. ]+$/, '');
  return cleaned || 'YouTube video';
}

export function formatDate(timestamp) {
  return new Date(timestamp).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

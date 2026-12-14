import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";

export function parsePageRange(input, pageCount) {
  const out = [];
  const text = String(input ?? "").trim();
  if (!text || /^all$/i.test(text)) return [...Array(pageCount).keys()];

  for (const chunk of text.split(",")) {
    const part = chunk.trim().toLowerCase();
    if (!part) continue;

    const m = part.match(/^(\d+|end)?\s*-\s*(\d+|end)?$/);
    if (m) {
      const from = m[1] === "end" ? pageCount : Number(m[1] ?? 1);
      const to = m[2] === "end" || m[2] === undefined ? pageCount : Number(m[2]);
      const step = from <= to ? 1 : -1;
      for (let p = from; step > 0 ? p <= to : p >= to; p += step) {
        if (p >= 1 && p <= pageCount) out.push(p - 1);
      }
      continue;
    }

    const n = part === "end" ? pageCount : Number(part);
    if (!Number.isInteger(n)) throw new Error(`"${chunk.trim()}" is not a page number`);
    if (n >= 1 && n <= pageCount) out.push(n - 1);
  }

  return out;
}

export async function open(bytes) {
  try {
    return await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (err) {
    if (/encrypt/i.test(err.message)) throw new Error("This PDF is password protected. Unlock it first.");
    throw new Error("This doesn't look like a valid PDF.");
  }
}

async function copyInto(source, indices) {
  const out = await PDFDocument.create();
  const pages = await out.copyPages(source, indices);
  pages.forEach((p) => out.addPage(p));
  return out;
}

const save = (doc) => doc.save();

export async function info(bytes) {
  const doc = await open(bytes);
  return {
    pages: doc.getPageCount(),
    title: doc.getTitle() ?? "",
    author: doc.getAuthor() ?? "",
    subject: doc.getSubject() ?? "",
    keywords: doc.getKeywords() ?? "",
  };
}

export async function merge(files) {
  if (files.length < 2) throw new Error("Pick at least two PDFs to merge.");
  const out = await PDFDocument.create();
  for (const bytes of files) {
    const src = await open(bytes);
    const pages = await out.copyPages(src, src.getPageIndices());
    pages.forEach((p) => out.addPage(p));
  }
  return save(out);
}

export async function extractPages(bytes, range) {
  const src = await open(bytes);
  const indices = parsePageRange(range, src.getPageCount());
  if (!indices.length) throw new Error("None of those pages are in this PDF.");
  return save(await copyInto(src, indices));
}

export async function removePages(bytes, range) {
  const src = await open(bytes);
  const drop = new Set(parsePageRange(range, src.getPageCount()));
  const keep = src.getPageIndices().filter((i) => !drop.has(i));
  if (!keep.length) throw new Error("That would remove every page.");
  return save(await copyInto(src, keep));
}

export async function reorderPages(bytes, order) {
  const src = await open(bytes);
  const first = [...new Set(parsePageRange(order, src.getPageCount()))];
  const rest = src.getPageIndices().filter((i) => !first.includes(i));
  return save(await copyInto(src, [...first, ...rest]));
}

export async function rotatePages(bytes, range, angle) {
  if (angle % 90 !== 0) throw new Error("Rotate by 90, 180 or 270 degrees.");
  const doc = await open(bytes);
  const pages = doc.getPages();
  for (const i of parsePageRange(range, pages.length)) {
    const page = pages[i];
    page.setRotation(degrees((page.getRotation().angle + angle + 360) % 360));
  }
  return save(doc);
}

export async function splitEvery(bytes, every) {
  every = Number(every);
  if (!Number.isInteger(every) || every < 1) throw new Error("Pages per file must be a whole number.");
  const src = await open(bytes);
  const total = src.getPageCount();
  const parts = [];
  for (let start = 0; start < total; start += every) {
    const indices = [...Array(Math.min(every, total - start)).keys()].map((i) => start + i);
    parts.push({ from: start + 1, to: start + indices.length, bytes: await save(await copyInto(src, indices)) });
  }
  return parts;
}

function hexToRgb(hex) {
  const n = parseInt(String(hex).replace("#", ""), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

function checkLatin(font, text) {
  try {
    font.encodeText(text);
  } catch {
    throw new Error("Only plain English letters, numbers and symbols work here for now.");
  }
}

export async function watermark(bytes, { text, opacity = 0.15, size = 60, color = "#888888", range = "all" }) {
  if (!text?.trim()) throw new Error("Type the watermark text.");
  const doc = await open(bytes);
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  checkLatin(font, text);

  const pages = doc.getPages();
  for (const i of parsePageRange(range, pages.length)) {
    const page = pages[i];
    const { width, height } = page.getSize();
    const fontSize = Math.min(size, (Math.hypot(width, height) * 0.8) / Math.max(1, font.widthOfTextAtSize(text, 1)));
    const textWidth = font.widthOfTextAtSize(text, fontSize);
    const angle = Math.atan2(height, width);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const lift = fontSize * 0.35;

    page.drawText(text, {
      x: width / 2 - (textWidth / 2) * cos + lift * sin,
      y: height / 2 - (textWidth / 2) * sin - lift * cos,
      size: fontSize,
      font,
      color: hexToRgb(color),
      opacity,
      rotate: degrees((angle * 180) / Math.PI),
    });
  }
  return save(doc);
}

export async function addPageNumbers(bytes, { format = "{n} / {total}", position = "bottom-center", start = 1, size = 11, skipFirst = false }) {
  const doc = await open(bytes);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  const counted = skipFirst ? pages.length - 1 : pages.length;
  const margin = 28;

  pages.forEach((page, i) => {
    if (skipFirst && i === 0) return;
    const n = Number(start) + i - (skipFirst ? 1 : 0);
    const label = format.replace(/\{n\}/g, n).replace(/\{total\}/g, counted + Number(start) - 1);
    checkLatin(font, label);

    const { width, height } = page.getSize();
    const w = font.widthOfTextAtSize(label, size);
    const [v, h] = position.split("-");
    const x = h === "left" ? margin : h === "right" ? width - margin - w : (width - w) / 2;
    const y = v === "top" ? height - margin : margin - size / 2;

    page.drawText(label, { x, y, size, font, color: rgb(0.2, 0.2, 0.2) });
  });
  return save(doc);
}

const PAGE_SIZES = { a4: [595.28, 841.89], letter: [612, 792] };

export async function imagesToPdf(images, { pageSize = "a4", margin = 24 } = {}) {
  if (!images.length) throw new Error("Pick at least one image.");
  const doc = await PDFDocument.create();

  for (const { bytes, type } of images) {
    const img = /png/i.test(type) ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);

    if (pageSize === "fit") {
      const page = doc.addPage([img.width, img.height]);
      page.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
      continue;
    }

    let [w, h] = PAGE_SIZES[pageSize] ?? PAGE_SIZES.a4;
    if (img.width > img.height) [w, h] = [h, w];
    const scale = Math.min((w - margin * 2) / img.width, (h - margin * 2) / img.height, 1);
    const dw = img.width * scale;
    const dh = img.height * scale;

    const page = doc.addPage([w, h]);
    page.drawImage(img, { x: (w - dw) / 2, y: (h - dh) / 2, width: dw, height: dh });
  }
  return save(doc);
}

export async function setMetadata(bytes, { title = "", author = "", subject = "", keywords = "", clear = false }) {
  const doc = await open(bytes);
  if (clear) {
    doc.setTitle("");
    doc.setAuthor("");
    doc.setSubject("");
    doc.setKeywords([]);
    doc.setCreator("");
    doc.setProducer("");
  } else {
    doc.setTitle(title);
    doc.setAuthor(author);
    doc.setSubject(subject);
    doc.setKeywords(keywords.split(",").map((k) => k.trim()).filter(Boolean));
  }
  return save(doc);
}

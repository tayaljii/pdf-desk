import { test } from "node:test";
import assert from "node:assert/strict";
import { PDFDocument, StandardFonts } from "pdf-lib";
import {
  parsePageRange,
  info,
  merge,
  extractPages,
  removePages,
  reorderPages,
  rotatePages,
  splitEvery,
  watermark,
  addPageNumbers,
  imagesToPdf,
  setMetadata,
} from "../src/tools.js";

async function makePdf(count, label = "P") {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= count; i++) {
    const page = doc.addPage([300 + i, 400]);
    page.drawText(`${label}${i}`, { x: 20, y: 20, font, size: 12 });
  }
  return doc.save();
}

const widths = async (bytes) =>
  (await PDFDocument.load(bytes)).getPages().map((p) => Math.round(p.getWidth()) - 300);

const PNG_1PX = Uint8Array.from(
  atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="),
  (c) => c.charCodeAt(0)
);

test("page ranges", () => {
  assert.deepEqual(parsePageRange("1-3, 7", 10), [0, 1, 2, 6]);
  assert.deepEqual(parsePageRange("3-1", 5), [2, 1, 0]);
  assert.deepEqual(parsePageRange("8-", 10), [7, 8, 9]);
  assert.deepEqual(parsePageRange("end", 4), [3]);
  assert.deepEqual(parsePageRange("", 3), [0, 1, 2]);
  assert.deepEqual(parsePageRange("2, 99", 3), [1]);
  assert.throws(() => parsePageRange("two", 3), /not a page number/);
});

test("merge keeps order", async () => {
  const out = await merge([await makePdf(2), await makePdf(3)]);
  assert.deepEqual(await widths(out), [1, 2, 1, 2, 3]);
});

test("extract, remove, reorder", async () => {
  const pdf = await makePdf(5);
  assert.deepEqual(await widths(await extractPages(pdf, "4, 1-2")), [4, 1, 2]);
  assert.deepEqual(await widths(await removePages(pdf, "2-3")), [1, 4, 5]);
  assert.deepEqual(await widths(await reorderPages(pdf, "5, 3")), [5, 3, 1, 2, 4]);
  await assert.rejects(removePages(pdf, "1-5"), /every page/);
  await assert.rejects(extractPages(pdf, "9"), /None of those/);
});

test("rotate adds to existing rotation", async () => {
  const once = await rotatePages(await makePdf(2), "1", 90);
  const twice = await rotatePages(once, "1", 270);
  const doc = await PDFDocument.load(once);
  assert.equal(doc.getPage(0).getRotation().angle, 90);
  assert.equal(doc.getPage(1).getRotation().angle, 0);
  assert.equal((await PDFDocument.load(twice)).getPage(0).getRotation().angle, 0);
});

test("split into chunks", async () => {
  const parts = await splitEvery(await makePdf(5), 2);
  assert.deepEqual(parts.map((p) => `${p.from}-${p.to}`), ["1-2", "3-4", "5-5"]);
  assert.deepEqual(await widths(parts[2].bytes), [5]);
});

test("watermark and page numbers keep page count", async () => {
  const pdf = await makePdf(3);
  assert.equal((await info(await watermark(pdf, { text: "DRAFT" }))).pages, 3);
  assert.equal((await info(await addPageNumbers(pdf, { position: "top-right", skipFirst: true }))).pages, 3);
  await assert.rejects(watermark(pdf, { text: "  " }), /watermark text/);
  await assert.rejects(watermark(pdf, { text: "नमस्ते" }), /plain English/);
});

test("images to pdf", async () => {
  const fit = await imagesToPdf([{ bytes: PNG_1PX, type: "image/png" }], { pageSize: "fit" });
  assert.equal((await PDFDocument.load(fit)).getPage(0).getWidth(), 1);
  const a4 = await imagesToPdf([{ bytes: PNG_1PX, type: "image/png" }, { bytes: PNG_1PX, type: "image/png" }]);
  assert.equal((await info(a4)).pages, 2);
});

test("metadata set and cleared", async () => {
  const pdf = await setMetadata(await makePdf(1), { title: "Notes", author: "Me", keywords: "a, b" });
  const meta = await info(pdf);
  assert.equal(meta.title, "Notes");
  assert.equal(meta.author, "Me");
  assert.equal((await info(await setMetadata(pdf, { clear: true }))).title, "");
});

test("bad input gets a readable error", async () => {
  await assert.rejects(info(new TextEncoder().encode("hello")), /valid PDF/);
});

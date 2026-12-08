// Turns the original artwork (PDFs, PNGs, JPGs in the project root) into
// web-sized WebP files inside docs/assets. Run with:  npm run build:assets
import fs from "node:fs";
import path from "node:path";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT = path.join(ROOT, "docs", "assets");
const PDFJS = path.join(ROOT, "node_modules", "pdfjs-dist").replaceAll("\\", "/");
const QUALITY = 82;

const out = (...p) => {
  const file = path.join(OUT, ...p);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  return file;
};
const kb = (b) => `${Math.round(b.length / 1024)} KB`;

// ---------- images ----------

async function readImage(file) {
  return loadImage(fs.readFileSync(path.join(ROOT, file)));
}

function resizeTo(img, maxW) {
  const scale = Math.min(1, maxW / img.width);
  const w = Math.round(img.width * scale);
  const h = Math.round(img.height * scale);
  const c = createCanvas(w, h);
  const ctx = c.getContext("2d");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, w, h);
  return c;
}

// Removes the white paper that surrounds an illustration, but only where it
// touches the image border (so white details *inside* the art are kept).
// Near-white pixels fade out smoothly so painted edges stay soft.
function removeWhiteBackground(canvas, floor = 205) {
  const { width: w, height: h } = canvas;
  const ctx = canvas.getContext("2d");
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const lightness = (i) => Math.min(d[i], d[i + 1], d[i + 2]);
  const seen = new Uint8Array(w * h);
  const stack = [];
  const push = (x, y) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const p = y * w + x;
    if (seen[p]) return;
    if (lightness(p * 4) < floor) return;
    seen[p] = 1;
    stack.push(p);
  };
  for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
  for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
  while (stack.length) {
    const p = stack.pop();
    const x = p % w, y = (p / w) | 0;
    push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1);
  }
  for (let p = 0; p < w * h; p++) {
    if (!seen[p]) continue;
    const i = p * 4;
    const alpha = Math.min(1, (255 - lightness(i)) / (255 - floor));
    if (alpha <= 0.02) { d[i + 3] = 0; continue; }
    // un-mix the white so edges don't keep a pale halo
    for (let c = 0; c < 3; c++) d[i + c] = Math.max(0, Math.min(255, 255 - (255 - d[i + c]) / alpha));
    d[i + 3] = Math.round(alpha * 255);
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function save(canvas, file, format = "image/webp") {
  const buf = format === "image/png" ? canvas.toBuffer("image/png") : canvas.toBuffer(format, QUALITY);
  fs.writeFileSync(out(file), buf);
  console.log(`  ${file.padEnd(44)} ${canvas.width}x${canvas.height}  ${kb(buf)}`);
}

const IMAGES = [
  // [source, output, max width, remove white background?]
  ["Portrait.png", "img/portrait.webp", 900, false],
  ["PhotoBIO.png", "img/photo-bio.webp", 700, true],
  ["Lamp.png", "img/lamp.webp", 1000, true],
  ["Sun.png", "img/sun.webp", 84, true],
  ["IMG_0175.jpeg", "work/portraits/portrait-01.webp", 1400, false],
  ["IMG_0179.jpeg", "work/portraits/portrait-02.webp", 1400, false],
  ["Encomenda_2020.jpg", "work/tattoo/encomenda-2020.webp", 1600, false],
  ["Cult.jpg", "work/tattoo/cult.webp", 1080, false],
  ["IMG_0188.jpeg", "work/tattoo/skeleton.webp", 1100, false],
  ["1000118975.jpg", "work/vector/havaianas.webp", 1500, false],
  ["1000118976.jpg", "work/vector/heroes.webp", 1280, false],
  ["Airplane.png", "work/vector/airplane.webp", 818, false],
];

// ---------- PDFs ----------

async function renderPdf(file, slug, widths) {
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(fs.readFileSync(path.join(ROOT, file))),
    standardFontDataUrl: `${PDFJS}/standard_fonts/`,
    cMapUrl: `${PDFJS}/cmaps/`,
    cMapPacked: true,
  }).promise;
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const base = page.getViewport({ scale: 1 });
    for (const [suffix, width] of Object.entries(widths)) {
      const vp = page.getViewport({ scale: width / base.width });
      const c = createCanvas(Math.round(vp.width), Math.round(vp.height));
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, c.width, c.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      save(c, `${slug}-${String(n).padStart(2, "0")}${suffix}.webp`);
    }
    page.cleanup();
  }
  return doc.numPages;
}

const PDFS = [
  // [source, output prefix, { filename suffix: width }]
  ["College_talk.pdf", "work/social/college-talk", { "": 1080 }],
  ["Schopenhauer.pdf", "work/social/schopenhauer", { "": 1080 }],
  ["Mindfulness.pdf", "work/decks/mindfulness", { "": 1600, "-thumb": 400 }],
  ["Prison.pdf", "work/decks/prison", { "": 1600, "-thumb": 400 }],
  ["Cartilha.pdf", "work/editorial/cartilha", { "": 2000 }],
];

// ---------- run ----------

console.log("Images");
for (const [src, dest, maxW, cutout] of IMAGES) {
  let c = resizeTo(await readImage(src), maxW);
  if (cutout) c = removeWhiteBackground(c);
  save(c, dest);
}
// favicon from the sun
{
  const sun = removeWhiteBackground(resizeTo(await readImage("Sun.png"), 84));
  const fav = createCanvas(64, 64);
  fav.getContext("2d").drawImage(sun, 0, 2, 64, 61);
  save(fav, "img/favicon.png", "image/png");
}

console.log("PDFs");
for (const [src, slug, widths] of PDFS) {
  const pages = await renderPdf(src, slug, widths);
  console.log(`  -> ${src}: ${pages} pages`);
}

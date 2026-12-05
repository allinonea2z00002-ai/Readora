/**
 * PDF text extraction for the "লেখা" (text / reflow) reader mode.
 *
 * Why this exists: pdf.js getTextContent() returns raw glyph runs, not
 * words. For Bengali PDFs printed by Chrome the raw items are fragments
 * ("বা", "চ্চ", "া") in VISUAL order (pre-base vowels before their
 * consonant), word spaces are separate ' ' items — some real, some
 * spurious ligature-gap placeholders — and justified lines stretch the
 * real spaces. Joining items naively gives glued words ("নয়।টেকনাফের
 * ঘাটছাড়ার") or split words ("মরু ভূমির"). The pipeline below rebuilds
 * real words from the item geometry and reorders the characters into
 * logical Bengali order.
 *
 * Measured against the book's own text (~/workspace/readora-prod/.work):
 * word accuracy 95.3% on the fixed-ToUnicode PDF (vromon-golpo-fixed-
 * tounicode.pdf). The remaining ~5% are mostly two words glued at a
 * word-final conjunct ("বৃদ্ধচাচা") — a zero-width ligature followed by
 * a fake space swallows the real word space, and no local rule separates
 * that from the same pattern inside one word ("সেন্টমার্টিনের"), so the
 * pipeline leaves those glued rather than risk splitting real words.
 *
 * NOTE: this needs a PDF whose ToUnicode maps are complete. The book's
 * ORIGINAL pdf (vromon-golpo-fixed.pdf) maps ligature glyphs to U+0000,
 * so pdf.js returns NULs and no pipeline can recover the lost characters.
 * The book file was therefore replaced (2026-12-05) with the
 * ToUnicode-fixed variant, which extracts with 0 NULs.
 */
import * as pdfjsLib from 'pdfjs-dist';
import { searchPlainText } from './bookSearch';
import type { PdfMatch } from './bookSearch';

export type TextBlock =
  | { kind: 'heading'; text: string }
  | { kind: 'para'; text: string }
  | { kind: 'image'; src: string; alt: string };

export type ExtractedPage = {
  /** 1-based page number, matching PdfReader's `page` state. */
  page: number;
  blocks: TextBlock[];
};

/* ------------------------------------------------------------------ */
/* Character normalisation (Bengali)                                   */
/* ------------------------------------------------------------------ */

const NUK = '়'; // U+09BC nukta
const YYA = '\u09DF'; // U+09DF
const RRA = '\u09DC'; // U+09DC
const RHA = '\u09DD'; // U+09DD

/** NFC + recompose য়/ড়/ঢ় (NFC decomposes them into base + nukta). */
function normFinal(s: string): string {
  return s
    .normalize('NFC')
    .split('য' + NUK)
    .join(YYA)
    .split('ড' + NUK)
    .join(RRA)
    .split('ঢ' + NUK)
    .join(RHA);
}

const PREBASE = new Set(['ি', 'ে', 'ৈ']); // U+09BF, U+09C7, U+09C8
const CONS = new Set<string>();
for (let cp = 0x0995; cp <= 0x09b9; cp++) CONS.add(String.fromCharCode(cp));
CONS.add('\u09DC').add('\u09DD').add('\u09DF');
const HALANT = '্'; // U+09CD
const MARKS = new Set(['ঁ', 'ং', 'ৗ']); // U+0981, U+0982, U+09D7
const VOWEL = new Set([
  'া', 'ি', 'ী', 'ু', 'ূ', 'ৃ', 'ে', 'ৈ', 'ো', 'ৌ', 'ঁ', 'ং',
]); // U+09BE..U+09CC + U+0981/82
const MARK_RE = /[ঁংা-ৌ্ৗ]/; // dependent vowel / halant / combining mark

/** Move a pre-base vowel sign (ি/ে/ৈ) to after the consonant cluster it
 *  belongs to: raw visual order "েদ" becomes logical "দে". Skips any
 *  combining marks (ঁ/ং/ৗ) sitting between the sign and its consonant. */
function reorder(line: string): string {
  const chars = [...line];
  const out: string[] = [];
  let i = 0;
  while (i < chars.length) {
    const c = chars[i];
    if (PREBASE.has(c)) {
      let j = i + 1;
      while (j < chars.length && MARKS.has(chars[j])) j++;
      if (j < chars.length && CONS.has(chars[j])) {
        for (let k = i + 1; k < j; k++) out.push(chars[k]);
        let e = j;
        out.push(chars[e]);
        while (
          e + 2 < chars.length &&
          chars[e + 1] === HALANT &&
          CONS.has(chars[e + 2])
        ) {
          out.push(chars[e + 1], chars[e + 2]);
          e += 2;
        }
        out.push(c);
        i = e + 1;
        continue;
      }
    }
    out.push(c);
    i++;
  }
  return out.join('');
}

/** Chandrabindu / anusvara sometimes come out swapped with the vowel
 *  sign that follows them; put the vowel first. */
function chandraSwap(s: string): string {
  const chars = [...s];
  for (let i = 0; i + 1 < chars.length; i++) {
    if (
      (chars[i] === 'ঁ' || chars[i] === 'ং') &&
      (chars[i + 1] === 'া' || chars[i + 1] === 'ে')
    ) {
      [chars[i], chars[i + 1]] = [chars[i + 1], chars[i]];
      i++;
    }
  }
  return chars.join('');
}

/** Move a reph (র্ drawn after its consonant) to before that consonant.
 *  A 'র্' (U+09B0 U+09CD) is a reph when: at word-end, or followed by a
 *  vowel sign, or immediately preceded by a pre-base vowel sign (ি/ে/ৈ).
 *  Otherwise it is a cluster-first 'র্' (e.g. গর্ব) and stays put. */
function rephFix(s: string): string {
  const chars = [...s];
  const out: string[] = [];
  let i = 0;
  while (i < chars.length) {
    if (chars[i] === 'র' && chars[i + 1] === HALANT) {
      const next = chars[i + 2];
      const prev = out.length ? out[out.length - 1] : null;
      const atEnd =
        next === undefined || next === ' ' || /[।.,;:!?"'’”)]/.test(next || '');
      const nextIsVowel = next !== undefined && VOWEL.has(next);
      const prevIsPrebase = prev !== null && PREBASE.has(prev);
      if (atEnd || nextIsVowel || prevIsPrebase) {
        let j = out.length - 1;
        while (j >= 0 && VOWEL.has(out[j])) j--;
        let k = j;
        while (k - 2 >= 0 && out[k - 1] === HALANT && CONS.has(out[k - 2])) k -= 2;
        if (k >= 0 && CONS.has(out[k])) {
          out.splice(k, 0, chars[i], chars[i + 1]);
          i += 2;
          continue;
        }
      }
    }
    out.push(chars[i]);
    i++;
  }
  return out.join('');
}

/** Remove spaces that split a syllable: a space before a dependent
 *  vowel sign / halant / combining mark, after a halant, or after a
 *  phala (halant + য/র/ল/ব — e.g. "ব্য া" -> "ব্যা"). Runs AFTER
 *  reorder, because in raw order a real word space can sit before a
 *  pre-base sign ("সাজেকের েমঘের") and must not be removed. */
function defakeSpaces(s: string): string {
  let out = s.replace(/ (?=[ঁংা-ৌ্ৗ])/g, '');
  out = out.replace(/(্) /g, '$1');
  out = out.replace(/(্[যরলব]) /g, '$1');
  return out;
}

/* ------------------------------------------------------------------ */
/* Line building                                                       */
/* ------------------------------------------------------------------ */

type RawItem = {
  str: string;
  x: number;
  y: number;
  w: number;
  h: number;
};

type DroppedSpace = { x: number; w: number };

/** Build one visual line's logical text from its pdf.js items.
 *  `medSpace` is the line's median ' ' width — real spaces cluster near
 *  it (justification stretches them, but the median is the unstretched
 *  advance); a fake ligature-gap space is ~2-3x the median on its line. */
function buildLine(items: RawItem[], medSpace: number): string {
  const sorted = [...items].sort((a, b) => a.x - b.x);
  const fs = Math.max(...sorted.map((it) => it.h || 0), 1);
  // Classify ' ' items; record dropped ranges (with the width of the
  // item that came right before each one) for the join step.
  // kept[] entries: { item, droppedBefore: DroppedSpace[] }.
  const kept: { item: RawItem; droppedBefore: DroppedSpace[] }[] = [];
  let pendingDropped: DroppedSpace[] = [];
  for (let k = 0; k < sorted.length; k++) {
    const it = sorted[k];
    const x = it.x;
    if (it.str === ' ') {
      const nx = k + 1 < sorted.length ? sorted[k + 1] : null;
      // Fake ligature-gap space signals (any one drops it):
      //  - the next item is ENTIRELY combining marks (a lone vowel sign
      //    / halant continuing the same syllable, e.g. the "া" after the
      //    "চ্চ" ligature). A word-initial fragment like "িদ" / "েন"
      //    starts with a pre-base vowel but CONTAINS a consonant, so it
      //    is a real word start — keep the space.
      //  - it sits at the exact same x as a neighbour (the zero-width
      //    ligature it belongs to).
      //  - it is far wider than the line's median space (a ligature-gap
      //    placeholder is ~2-3x the median; real spaces on one line are
      //    stretched uniformly, so they stay near the median).
      const nextStr = nx ? nx.str : '';
      const nextAllMarks =
        nextStr.length > 0 && [...nextStr].every((ch) => MARK_RE.test(ch));
      const px = k > 0 ? sorted[k - 1].x : null;
      const sameX =
        (px !== null && Math.abs(x - px) < 0.1) ||
        (nx !== null && Math.abs(x - nx.x) < 0.1);
      const relFake = medSpace > 0 && (it.w || 0) > 1.1 * medSpace;
      if (nextAllMarks || sameX || relFake) {
        pendingDropped.push({ x: it.x, w: it.w || 0 });
        continue;
      }
    }
    kept.push({ item: it, droppedBefore: pendingDropped });
    pendingDropped = [];
  }
  let s = '';
  for (let k = 0; k < kept.length; k++) {
    const { item: it, droppedBefore } = kept[k];
    if (k > 0) {
      const prev = kept[k - 1].item;
      let gap = it.x - (prev.x + prev.w);
      // A dropped fake space spans the gap it left: subtract the part
      // of each dropped range that lies between the two items, so a
      // ligature hole is never mistaken for a word gap ("মরু ভূমির").
      const prevEnd = prev.x + prev.w;
      for (const d of droppedBefore) {
        const overlap = Math.max(
          0,
          Math.min(it.x, d.x + d.w) - Math.max(prevEnd, d.x),
        );
        gap -= overlap;
      }
      // A real word gap with no ' ' item: the previous glyph has real
      // width and the gap is wide. (Intra-word syllable gaps stay under
      // ~0.25 x the font size; word gaps are above it.)
      if (prev.w > 0.5 && gap > 0.25 * fs && !s.endsWith(' ')) s += ' ';
    }
    s += it.str;
  }
  // Order matters: reorder FIRST (a pre-base sign sits before its
  // consonant in raw order, so a real word space before it LOOKS like a
  // fake space). Only after reordering can fake-space removal run.
  s = rephFix(s);
  s = reorder(s);
  s = chandraSwap(s);
  s = defakeSpaces(s);
  s = normFinal(s);
  s = s.replace(/\u200B/g, '');
  return s;
}

/* ------------------------------------------------------------------ */
/* Page extraction                                                     */
/* ------------------------------------------------------------------ */

type LineOut = { y: number; fs: number; text: string };

type PageImage = { topY: number; src: string };

/** The image object `page.objs.get()` resolves to in pdfjs-dist 4.x.
 *  The worker sends an ImageBitmap when OffscreenCanvas is supported
 *  (Chrome) — then `data` is null and there is NO `kind`. Without
 *  OffscreenCanvas the worker sends raw pixel bytes with kind 1 =
 *  grayscale (1 byte/px), 2 = RGB (3 bytes/px), 3 = RGBA (4 bytes/px).
 *  (The old code assumed the pre-4.x shape `{kind, data}` only, so
 *  `img.data` was null, the conversion threw, and every image was
 *  silently dropped — লেখা mode showed text but no images.) */
type PdfImageObj = {
  width: number;
  height: number;
  kind?: number;
  data?: Uint8Array | Uint8ClampedArray | null;
  bitmap?: ImageBitmap | null;
};

/** Convert a pdf.js image object to a downscaled JPEG data URL. */
function imageToDataUrl(img: PdfImageObj): string | null {
  try {
    const { width, height } = img;
    if (!width || !height) return null;
    // Downscale to at most 900 px wide — chapter art is shown at ~700 px.
    const MAX_W = 900;
    // Modern path: the worker already decoded the image into an
    // ImageBitmap — draw it (downscaling in the same step) and export.
    // (Do NOT close the bitmap: page.objs caches it and the canvas
    // renderer draws the same object in page/scroll mode.)
    if (img.bitmap) {
      const scale = width > MAX_W ? MAX_W / width : 1;
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(img.bitmap, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', 0.82);
    }
    // Legacy / no-OffscreenCanvas path: raw pixel bytes + kind.
    if (!img.data) return null;
    let kind = img.kind;
    if (kind !== 1 && kind !== 2 && kind !== 3) {
      // No kind on the object — infer it from the byte length.
      const n = img.data.length;
      if (n === width * height * 4) kind = 3;
      else if (n === width * height * 3) kind = 2;
      else if (n === width * height) kind = 1;
      else return null;
    }
    const src = img.data as Uint8Array;
    const rgba = new Uint8ClampedArray(width * height * 4);
    if (kind === 3) {
      rgba.set(src.subarray(0, width * height * 4));
    } else if (kind === 2) {
      for (let i = 0, j = 0; i < width * height; i++, j += 3) {
        rgba[i * 4] = src[j] ?? 0;
        rgba[i * 4 + 1] = src[j + 1] ?? 0;
        rgba[i * 4 + 2] = src[j + 2] ?? 0;
        rgba[i * 4 + 3] = 255;
      }
    } else {
      // Grayscale (kind 1): one byte per pixel.
      for (let i = 0; i < width * height; i++) {
        const v = src[i] ?? 0;
        rgba[i * 4] = v;
        rgba[i * 4 + 1] = v;
        rgba[i * 4 + 2] = v;
        rgba[i * 4 + 3] = 255;
      }
    }
    const full = document.createElement('canvas');
    full.width = width;
    full.height = height;
    const fctx = full.getContext('2d');
    if (!fctx) return null;
    fctx.putImageData(new ImageData(rgba, width, height), 0, 0);
    // Downscale to at most 900 px wide — chapter art is shown at ~700 px.
    if (width <= MAX_W) return full.toDataURL('image/jpeg', 0.82);
    const small = document.createElement('canvas');
    const scale = MAX_W / width;
    small.width = MAX_W;
    small.height = Math.max(1, Math.round(height * scale));
    const sctx = small.getContext('2d');
    if (!sctx) return full.toDataURL('image/jpeg', 0.82);
    sctx.drawImage(full, 0, 0, small.width, small.height);
    return small.toDataURL('image/jpeg', 0.82);
  } catch {
    return null;
  }
}

/** Extract one page: text lines (grouped into heading / paragraph
 *  blocks) plus its images, ordered top-to-bottom as they appear. */
async function extractPage(
  doc: pdfjsLib.PDFDocumentProxy,
  pageNum: number,
): Promise<ExtractedPage> {
  const page = await doc.getPage(pageNum);
  const blocks: TextBlock[] = [];
  try {
    const tc = await page.getTextContent();
    const raw: RawItem[] = (tc.items as Array<Record<string, unknown>>)
      .filter((it) => typeof it.str === 'string' && (it.str as string).length > 0)
      .map((it) => ({
        str: it.str as string,
        x: (it.transform as number[])[4] ?? 0,
        y: (it.transform as number[])[5] ?? 0,
        w: (it.width as number) || 0,
        h: (it.height as number) || 0,
      }));
    // Group items into visual lines by baseline y.
    const lineGroups: RawItem[][] = [];
    for (const it of raw) {
      const h = it.h || 10;
      let line = lineGroups.find(
        (g) => Math.abs(g[0].y - it.y) < h * 0.6,
      );
      if (!line) {
        line = [];
        lineGroups.push(line);
      }
      line.push(it);
    }
    lineGroups.sort((a, b) => b[0].y - a[0].y);
    const lines: LineOut[] = [];
    for (const g of lineGroups) {
      const spaceWidths = g
        .filter((it) => it.str === ' ' && it.w)
        .map((it) => it.w)
        .sort((a, b) => a - b);
      const medSpace = spaceWidths.length
        ? spaceWidths[Math.floor(spaceWidths.length / 2)]
        : 0;
      const text = buildLine(g, medSpace);
      if (!text.trim()) continue;
      const fs = Math.max(...g.map((it) => it.h || 0), 1);
      lines.push({ y: g[0].y, fs, text });
    }
    // Body font size = the median line size on this page.
    const bodyFs = (() => {
      const sizes = lines.map((l) => l.fs).sort((a, b) => a - b);
      return sizes.length ? sizes[Math.floor(sizes.length / 2)] : 12;
    })();
    // Median line gap (baseline to baseline) for paragraph breaks.
    const gaps: number[] = [];
    for (let i = 1; i < lines.length; i++) {
      const g = lines[i - 1].y - lines[i].y;
      if (g > 0) gaps.push(g);
    }
    gaps.sort((a, b) => a - b);
    const medGap = gaps.length ? gaps[Math.floor(gaps.length / 2)] : bodyFs * 1.5;
    // Lines -> blocks: a line set in a much larger size is a heading;
    // otherwise consecutive lines belong to one paragraph until the
    // vertical gap jumps (a paragraph break in the source).
    type Para = { topY: number; text: string; heading?: boolean };
    const paras: Para[] = [];
    let cur: Para | null = null;
    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i];
      const isHeading = ln.fs > bodyFs * 1.25;
      if (isHeading) {
        if (cur) {
          paras.push(cur);
          cur = null;
        }
        paras.push({ topY: ln.y, text: ln.text, heading: true });
        continue;
      }
      const gap = i > 0 ? lines[i - 1].y - ln.y : 0;
      // Measured on this book: body lines 24–25 pt, paragraph gaps 37–38
      // (≈1.5x), so 1.35x splits paragraphs without splitting lines.
      if (!cur || gap > medGap * 1.35) {
        if (cur) paras.push(cur);
        cur = { topY: ln.y, text: ln.text };
      } else {
        cur.text += ' ' + ln.text;
      }
    }
    if (cur) paras.push(cur);
    // Images on this page, with their top edge (PDF coords, y up).
    const images: PageImage[] = [];
    try {
      const ops = await page.getOperatorList();
      const OPS = (pdfjsLib as unknown as { OPS: Record<string, number> }).OPS;
      let ctm = [1, 0, 0, 1, 0, 0];
      const stack: number[][] = [];
      const found: { name: string; topY: number }[] = [];
      for (let i = 0; i < ops.fnArray.length; i++) {
        const fn = ops.fnArray[i];
        const args = ops.argsArray[i] as number[];
        if (fn === OPS.save) stack.push([...ctm]);
        else if (fn === OPS.restore) {
          if (stack.length) ctm = stack.pop() as number[];
        } else if (fn === OPS.transform) {
          const [a, b, c, d, e, f] = args;
          ctm = [
            ctm[0] * a + ctm[2] * b,
            ctm[1] * a + ctm[3] * b,
            ctm[0] * c + ctm[2] * d,
            ctm[1] * c + ctm[3] * d,
            ctm[0] * e + ctm[2] * f + ctm[4],
            ctm[1] * e + ctm[3] * f + ctm[5],
          ];
        } else if (fn === OPS.paintImageXObject) {
          const topY = ctm[5] + Math.max(0, ctm[3]);
          found.push({ name: args[0] as unknown as string, topY });
        }
      }
      for (const f of found) {
        try {
          const obj = await new Promise<Record<string, unknown> | null>(
            (resolve) => {
              try {
                (page.objs as unknown as { get: (n: string, cb: (o: unknown) => void) => void }).get(
                  f.name,
                  (o) => resolve((o as Record<string, unknown>) ?? null),
                );
              } catch {
                resolve(null);
              }
            },
          );
          if (!obj || typeof obj.width !== 'number' || typeof obj.height !== 'number')
            continue;
          // Skip tiny images (icons / ornaments): chapter art is large.
          if (obj.width < 200 || obj.height < 100) continue;
          const src = imageToDataUrl(obj as unknown as PdfImageObj);
          if (src) images.push({ topY: f.topY, src });
        } catch {
          /* one bad image must not kill the page */
        }
      }
    } catch {
      /* a page without a readable operator list still has its text */
    }
    // Merge paragraphs + images in reading order (top of page first).
    // An image goes before the first paragraph whose top sits below it.
    images.sort((a, b) => b.topY - a.topY);
    let imgIdx = 0;
    for (const p of paras) {
      while (imgIdx < images.length && images[imgIdx].topY > p.topY) {
        blocks.push({
          kind: 'image',
          src: images[imgIdx].src,
          alt: '',
        });
        imgIdx++;
      }
      const isHeading = p.heading === true;
      blocks.push(
        isHeading
          ? { kind: 'heading', text: p.text }
          : { kind: 'para', text: p.text },
      );
    }
    while (imgIdx < images.length) {
      blocks.push({ kind: 'image', src: images[imgIdx].src, alt: '' });
      imgIdx++;
    }
  } catch {
    /* unreadable page -> no blocks; the page entry still exists so
       page numbers stay aligned */
  }
  return { page: pageNum, blocks };
}

/** Extract the whole document into per-page text blocks. Yields to the
 *  event loop every few pages so the loading indicator stays alive.
 *  `onProgress(done, total)` reports page counts for the spinner. */
export async function extractPdfText(
  doc: pdfjsLib.PDFDocumentProxy,
  onProgress?: (done: number, total: number) => void,
): Promise<ExtractedPage[]> {
  const total = doc.numPages;
  const out: ExtractedPage[] = [];
  for (let p = 1; p <= total; p++) {
    out.push(await extractPage(doc, p));
    onProgress?.(p, total);
    if (p % 3 === 0) {
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    }
  }
  return out;
}

/** Plain text of one page (headings + paragraphs, images skipped). */
export function pageText(pg: ExtractedPage): string {
  return pg.blocks
    .filter((b) => b.kind !== 'image')
    .map((b) => (b as { text: string }).text)
    .join('\n');
}

/** Search the EXTRACTED text (not pdf.js's raw items — those split
 *  Bengali words across items, so a query like "টেকনাফ" would never
 *  match). Returns PdfMatch results in the same shape as searchPdf, so
 *  InBookSearch works unchanged. */
export function searchExtractedText(
  pages: ExtractedPage[],
  query: string,
): PdfMatch[] {
  const q = query.trim();
  if (!q) return [];
  const out: PdfMatch[] = [];
  for (const pg of pages) {
    if (out.length >= 200) break;
    const text = pageText(pg);
    if (!text) continue;
    for (const m of searchPlainText(text, q)) {
      if (out.length >= 200) break;
      out.push({
        kind: 'pdf',
        page: pg.page,
        text: m.text,
        snippet: m.context,
        context: m.context,
        start: m.start,
        end: m.end,
      });
    }
  }
  return out;
}

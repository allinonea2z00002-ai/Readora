/**
 * In-book search — pure functions, no React.
 *
 * Three content shapes, three searchers:
 *  - plain text  (TextReader's built-in sample text)  -> searchPlainText
 *  - pdf.js document (PdfReader's docRef)             -> searchPdf
 *  - epub.js book (EpubReader's bookRef)              -> searchEpub
 *
 * Matching rules (shared):
 *  - Case-insensitive. Bengali has no case, so lower-casing is a no-op
 *    for Bengali text and safe for English.
 *  - The query is only trimmed. No NFC/NFD normalisation and no
 *    character folding: normalising can change string length / split
 *    Bengali conjuncts, which would corrupt the match offsets.
 *  - Offsets are always taken from the ORIGINAL (un-lower-cased) text,
 *    by searching the lower-cased copy and slicing the original at the
 *    same indices. For Bengali + ASCII English, toLowerCase() is
 *    length-preserving, so the indices line up.
 *  - Every match carries `start` / `end` — the offsets of the query
 *    INSIDE `context` — so a UI can emphasise the query by slicing
 *    `context.slice(0, start)` / `context.slice(start, end)` /
 *    `context.slice(end)` without re-searching.
 */

export const SEARCH_MAX_MATCHES = 200;
export const SEARCH_DEFAULT_CONTEXT_CHARS = 40;

/** Yield to the event loop so a long scan never freezes the reader UI. */
function yieldToUi(): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, 0));
}

/** All indices of `needle` inside `haystack` (both already lower-cased). */
function findAllIndices(haystack: string, needle: string): number[] {
  const out: number[] = [];
  let from = 0;
  for (;;) {
    const i = haystack.indexOf(needle, from);
    if (i < 0) break;
    out.push(i);
    // Advance by 1 (not needle.length) so overlapping matches are found.
    from = i + 1;
  }
  return out;
}

export type SearchContext = {
  /** The snippet shown in the result list: ~`contextChars` chars of
   *  surrounding text on each side of the match. */
  context: string;
  /** Offset of the query inside `context`. */
  start: number;
  /** End offset of the query inside `context` (`start + query.length`). */
  end: number;
};

/** Build a context snippet around one match in the original text. */
function makeContext(
  original: string,
  index: number,
  queryLength: number,
  contextChars: number,
): SearchContext {
  const contextStart = Math.max(0, index - contextChars);
  const contextEnd = Math.min(original.length, index + queryLength + contextChars);
  const context = original.slice(contextStart, contextEnd);
  return {
    context,
    start: index - contextStart,
    end: index - contextStart + queryLength,
  };
}

/* ------------------------------------------------------------------ */
/* Plain text                                                          */
/* ------------------------------------------------------------------ */

export type PlainTextMatch = SearchContext & {
  kind: 'text';
  /** Character offset of the match in the full text. */
  index: number;
  /** The matched text exactly as it appears in the book. */
  text: string;
  /** Alias for `context`, kept so every match type has a `snippet`. */
  snippet: string;
};

/**
 * Search one plain-text string. Returns matches in document order,
 * capped at `SEARCH_MAX_MATCHES` (200).
 */
export function searchPlainText(
  text: string,
  query: string,
  contextChars: number = SEARCH_DEFAULT_CONTEXT_CHARS,
): PlainTextMatch[] {
  const q = query.trim();
  if (!q || !text) return [];
  const needle = q.toLowerCase();
  const haystack = text.toLowerCase();
  const out: PlainTextMatch[] = [];
  for (const index of findAllIndices(haystack, needle)) {
    if (out.length >= SEARCH_MAX_MATCHES) break;
    const ctx = makeContext(text, index, q.length, contextChars);
    out.push({
      kind: 'text',
      index,
      text: text.slice(index, index + q.length),
      snippet: ctx.context,
      ...ctx,
    });
  }
  return out;
}

/**
 * Search a whole `BookText` ({ chapters: { title, paras }[] }) and keep
 * the chapter / paragraph location of every match, so TextReader can
 * jump straight to it. This is the helper TextReader should actually
 * call; `searchPlainText` is the per-string primitive underneath it.
 */
export type BookTextMatch = PlainTextMatch & {
  chapter: number;
  para: number;
  /** Offset of the match inside its paragraph. */
  indexInPara: number;
};

export function searchBookText(
  bookText: { chapters: { title: string; paras: string[] }[] },
  query: string,
  contextChars: number = SEARCH_DEFAULT_CONTEXT_CHARS,
): BookTextMatch[] {
  const q = query.trim();
  if (!q) return [];
  const out: BookTextMatch[] = [];
  for (let chapter = 0; chapter < bookText.chapters.length; chapter++) {
    const ch = bookText.chapters[chapter];
    if (!ch) continue;
    for (let para = 0; para < ch.paras.length; para++) {
      if (out.length >= SEARCH_MAX_MATCHES) return out;
      const paraText = ch.paras[para] ?? '';
      for (const m of searchPlainText(paraText, q, contextChars)) {
        if (out.length >= SEARCH_MAX_MATCHES) return out;
        out.push({ ...m, chapter, para, indexInPara: m.index });
      }
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* PDF (pdf.js)                                                        */
/* ------------------------------------------------------------------ */

export type PdfMatch = SearchContext & {
  kind: 'pdf';
  /** 1-based page number, matching PdfReader's `page` state. */
  page: number;
  /** The matched text exactly as extracted from the page. */
  text: string;
  /** Alias for `context`. */
  snippet: string;
};

/**
 * Search a pdf.js document (`PDFDocumentProxy`, the object PdfReader
 * keeps in `docRef.current`). Iterates pages in order, extracting each
 * page's text with `getTextContent()`. Yields to the event loop every
 * 3 pages and reports progress, so the UI stays responsive on long
 * books. Capped at `SEARCH_MAX_MATCHES` (200); stops scanning early
 * once the cap is hit.
 *
 * NOTE: this only finds text pdf.js can extract. A scanned/image-only
 * PDF has no text layer, so it returns no matches for that book.
 */
export async function searchPdf(
  pdfDoc: any,
  query: string,
  onProgress?: (done: number, total: number) => void,
): Promise<PdfMatch[]> {
  const q = query.trim();
  if (!q || !pdfDoc || typeof pdfDoc.numPages !== 'number') return [];
  const needle = q.toLowerCase();
  const total = pdfDoc.numPages;
  const out: PdfMatch[] = [];
  for (let pageNum = 1; pageNum <= total; pageNum++) {
    let pageText = '';
    try {
      const page = await pdfDoc.getPage(pageNum);
      const content = await page.getTextContent();
      // pdf.js splits a page into items (often one per word/line).
      // Join with a space: joining with '' would glue words together
      // and joining with '\n' would break phrase matches across lines.
      pageText = (content?.items ?? [])
        .map((item: any) => (typeof item?.str === 'string' ? item.str : ''))
        .join(' ');
    } catch {
      // A single unreadable page must not kill the whole search.
      pageText = '';
    }
    if (pageText) {
      const haystack = pageText.toLowerCase();
      for (const index of findAllIndices(haystack, needle)) {
        if (out.length >= SEARCH_MAX_MATCHES) {
          onProgress?.(pageNum, total);
          return out;
        }
        const ctx = makeContext(pageText, index, q.length, SEARCH_DEFAULT_CONTEXT_CHARS);
        out.push({
          kind: 'pdf',
          page: pageNum,
          text: pageText.slice(index, index + q.length),
          snippet: ctx.context,
          ...ctx,
        });
      }
    }
    onProgress?.(pageNum, total);
    // Yield every 3 pages so taps/scrolls are not blocked on long books.
    if (pageNum % 3 === 0) await yieldToUi();
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* EPUB (epub.js)                                                      */
/* ------------------------------------------------------------------ */

export type EpubMatch = SearchContext & {
  kind: 'epub';
  /** epub.js CFI base of the spine section (e.g. "/6/4[...]!/...").
   *  `rendition.display(cfi)` jumps to it. May be '' for a section
   *  without a CFI — jump by `href` in that case. */
  cfi: string;
  /** Spine item href (e.g. "chapter-2.xhtml"). */
  href: string;
  /** The matched text exactly as it appears in the section. */
  text: string;
  /** Alias for `context`. */
  snippet: string;
};

/** Plain text out of a loaded epub.js section (Contents / Document). */
function sectionText(loaded: any): string {
  if (!loaded) return '';
  // Section.load() resolves to a Contents object whose `.document` is
  // the section's DOM document; older shapes expose textContent directly.
  const doc = loaded.document ?? loaded;
  const text =
    doc?.body?.textContent ??
    doc?.documentElement?.textContent ??
    loaded?.textContent ??
    '';
  // Collapse the whitespace runs HTML leaves behind (newlines/indents
  // between tags) so context snippets read cleanly. Single spaces only:
  // never touch characters inside words, so Bengali conjuncts survive.
  return String(text).replace(/\s+/g, ' ').trim();
}

/**
 * Search an epub.js book (the object EpubReader keeps in
 * `bookRef.current`). Loads each spine section in order with
 * `section.load()`, reads its text via `textContent` (HTML tags are
 * never in the text — they live in the DOM, not in textContent), and
 * unloads the section again so memory does not grow with the book.
 * Pass `currentHref` (the href of the section the rendition is
 * currently showing) and that section is left loaded — unloading the
 * displayed section can blank the rendition until the next navigation.
 * Capped at `SEARCH_MAX_MATCHES` (200). Caller must call this only
 * after `book.ready` has resolved (the spine is empty before that).
 */
export async function searchEpub(
  book: any,
  query: string,
  currentHref?: string,
): Promise<EpubMatch[]> {
  const q = query.trim();
  if (!q || !book?.spine?.spineItems?.length) return [];
  const needle = q.toLowerCase();
  const out: EpubMatch[] = [];
  const items: any[] = book.spine.spineItems;
  for (let i = 0; i < items.length; i++) {
    const section = items[i];
    let text = '';
    try {
      const loaded = await section.load();
      text = sectionText(loaded);
    } catch {
      text = '';
    } finally {
      // Leave the currently displayed section loaded (see doc comment).
      if (!currentHref || section.href !== currentHref) {
        try {
          section.unload();
        } catch {
          /* ignore — a section that never loaded has nothing to unload */
        }
      }
    }
    if (text) {
      const haystack = text.toLowerCase();
      for (const index of findAllIndices(haystack, needle)) {
        if (out.length >= SEARCH_MAX_MATCHES) return out;
        const ctx = makeContext(text, index, q.length, SEARCH_DEFAULT_CONTEXT_CHARS);
        out.push({
          kind: 'epub',
          cfi: typeof section.cfiBase === 'string' ? section.cfiBase : '',
          href: typeof section.href === 'string' ? section.href : '',
          text: text.slice(index, index + q.length),
          snippet: ctx.context,
          ...ctx,
        });
      }
    }
    // Yield every 3 sections; a big EPUB can have hundreds of them.
    if (i % 3 === 2) await yieldToUi();
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Shared result type                                                  */
/* ------------------------------------------------------------------ */

/** Any in-book search hit, from any of the three readers. */
export type SearchMatch = PlainTextMatch | BookTextMatch | PdfMatch | EpubMatch;

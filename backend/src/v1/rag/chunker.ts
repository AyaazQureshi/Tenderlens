import type { PageText } from './pdf';

export interface Chunk {
  index: number;
  /** First and last page (1-based) that contributed text to this chunk. */
  pageStart: number;
  pageEnd: number;
  text: string;
}

export interface ChunkOptions {
  /** Target upper bound for chunk length in characters. */
  maxChars?: number;
  /** Approximate characters repeated at the start of the next chunk. */
  overlapChars?: number;
  /** Chunks with fewer alphanumeric characters than this are dropped (page numbers, rules). */
  minAlnumChars?: number;
}

const DEFAULTS: Required<ChunkOptions> = {
  maxChars: 1100,
  overlapChars: 200,
  minAlnumChars: 15,
};

interface Unit {
  text: string;
  page: number;
}

const TERMINAL_PUNCT = /[.:;!?)\]”"']$/;
/** Don't end a chunk at a page break unless it already holds at least this much real text. */
const MIN_ALNUM_TO_BREAK_AT_PAGE = 40;
const STARTS_LOWER = /^[a-z]/;

/**
 * PDF extraction yields one string per visual line. Re-join lines that were merely
 * wrapped by the page layout (previous line has no terminal punctuation and the next
 * starts in lower case) while keeping list items, headings and table rows on their own
 * lines. Never joins across pages, so page attribution stays exact.
 */
export const unwrapLines = (lines: string[]): string[] => {
  const out: string[] = [];
  for (const line of lines) {
    const prev = out[out.length - 1];
    if (prev !== undefined && !TERMINAL_PUNCT.test(prev) && STARTS_LOWER.test(line)) {
      out[out.length - 1] = `${prev} ${line}`;
    } else {
      out.push(line);
    }
  }
  return out;
};

/** Split an over-long line on sentence boundaries, then on whitespace as a last resort. */
const splitLongLine = (line: string, maxChars: number): string[] => {
  if (line.length <= maxChars) return [line];

  const sentences = line.split(/(?<=[.;!?])\s+/);
  const parts: string[] = [];
  let current = '';
  const flush = () => {
    if (current) parts.push(current);
    current = '';
  };

  for (const sentence of sentences) {
    if (sentence.length > maxChars) {
      flush();
      let rest = sentence;
      while (rest.length > maxChars) {
        let cut = rest.lastIndexOf(' ', maxChars);
        if (cut < maxChars * 0.5) cut = maxChars; // no sensible space; hard cut
        parts.push(rest.slice(0, cut).trim());
        rest = rest.slice(cut).trim();
      }
      if (rest) current = rest;
      continue;
    }
    if (current && current.length + 1 + sentence.length > maxChars) flush();
    current = current ? `${current} ${sentence}` : sentence;
  }
  flush();
  return parts;
};

const buildUnits = (pages: PageText[], maxChars: number): Unit[] => {
  const units: Unit[] = [];
  for (const { page, text } of pages) {
    if (!text.trim()) continue;
    const lines = unwrapLines(text.split('\n').filter((l) => l.length > 0));
    for (const line of lines) {
      for (const piece of splitLongLine(line, maxChars)) {
        if (piece) units.push({ text: piece, page });
      }
    }
  }
  return units;
};

const alnumCount = (s: string) => (s.match(/[\p{L}\p{N}]/gu) ?? []).length;

export const chunkPages = (pages: PageText[], options: ChunkOptions = {}): Chunk[] => {
  const { maxChars, overlapChars, minAlnumChars } = { ...DEFAULTS, ...options };
  const units = buildUnits(pages, maxChars);
  if (units.length === 0) return [];

  const chunks: Chunk[] = [];
  const windowLenOf = (w: Unit[]) => w.reduce((n, u, i) => n + u.text.length + (i ? 1 : 0), 0);
  let window: Unit[] = [];
  let windowLen = 0; // characters including '\n' separators

  const emit = () => {
    const text = window.map((u) => u.text).join('\n');
    if (alnumCount(text) >= minAlnumChars || chunks.length === 0) {
      chunks.push({
        index: chunks.length,
        pageStart: Math.min(...window.map((u) => u.page)),
        pageEnd: Math.max(...window.map((u) => u.page)),
        text,
      });
    }
  };

  /** Keep trailing units totalling <= overlapChars as the seed of the next window. */
  const seedFromOverlap = () => {
    const seed: Unit[] = [];
    let len = 0;
    for (let i = window.length - 1; i >= 1; i--) {
      // i >= 1: never carry over the entire window, otherwise we could loop forever
      const add = window[i].text.length + (seed.length ? 1 : 0);
      if (len + add > overlapChars) break;
      seed.unshift(window[i]);
      len += add;
    }
    window = seed;
    windowLen = windowLenOf(seed);
  };

  for (const unit of units) {
    // Page break: close the chunk here (no overlap carried across the break) once it holds
    // substantive text. This keeps page citations precise instead of blending neighbouring
    // pages into one chunk. The one exception is a sentence that visibly continues onto the
    // next page (previous line unfinished AND next page starts in lower case): that chunk
    // keeps spanning both pages.
    const prev = window[window.length - 1];
    const continuesAcrossPage =
      prev !== undefined && !TERMINAL_PUNCT.test(prev.text) && STARTS_LOWER.test(unit.text);
    if (
      prev &&
      prev.page !== unit.page &&
      !continuesAcrossPage &&
      alnumCount(window.map((u) => u.text).join(' ')) >= MIN_ALNUM_TO_BREAK_AT_PAGE
    ) {
      emit();
      window = [];
      windowLen = 0;
    }

    const addLen = unit.text.length + (window.length ? 1 : 0);
    if (window.length > 0 && windowLen + addLen > maxChars) {
      emit();
      seedFromOverlap();
      // The overlap seed must not push the next chunk past maxChars: trim it from the
      // front (oldest first) until the incoming unit fits, or drop it entirely.
      while (window.length > 0 && windowLen + unit.text.length + 1 > maxChars) {
        window.shift();
        windowLen = windowLenOf(window);
      }
    }
    window.push(unit);
    windowLen += unit.text.length + (window.length > 1 ? 1 : 0);
  }

  // The window always holds at least one unit not yet emitted (each unit is pushed after
  // any emit), so the final window is always emitted.
  if (window.length > 0) emit();

  return chunks.map((c, i) => ({ ...c, index: i }));
};

export const formatPageLabel = (pageStart: number, pageEnd: number): string =>
  pageStart === pageEnd ? `Page ${pageStart}` : `Pages ${pageStart}–${pageEnd}`;

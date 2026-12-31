// Minimal dependency-free PDF writer (A4, standard Helvetica fonts, text + rules + filled rects).
// Only what the Purchase Order document needs; text is limited to Latin-1.

const REG = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556,
  556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556,
  556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];
const BOLD = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556,
  556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611,
  611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
];

export const PAGE_W = 595.28;
export const PAGE_H = 841.89;

/** Replaces characters that Latin-1 / the standard fonts cannot show. */
export const sanitize = (s: string) =>
  String(s ?? '')
    .replace(/₹/g, 'Rs.')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/…/g, '...')
    .replace(/[\r\t]/g, ' ')
    .replace(/[^\n\x20-\x7E\xA0-\xFF]/g, '?');

export const textWidth = (s: string, size: number, bold = false) => {
  const t = bold ? BOLD : REG;
  let w = 0;
  for (const ch of sanitize(s)) {
    const c = ch.charCodeAt(0);
    w += c >= 32 && c <= 126 ? t[c - 32] : 556;
  }
  return (w * size) / 1000;
};

/** Word-wraps to a width; honours \n and splits over-long words. */
export const wrapText = (s: string, width: number, size: number, bold = false): string[] => {
  const out: string[] = [];
  for (const para of sanitize(s).split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      let w = word;
      while (textWidth(w, size, bold) > width && w.length > 1) {
        let cut = w.length - 1;
        while (cut > 1 && textWidth(w.slice(0, cut), size, bold) > width) cut--;
        if (line) { out.push(line); line = ''; }
        out.push(w.slice(0, cut));
        w = w.slice(cut);
      }
      const next = line ? `${line} ${w}` : w;
      if (line && textWidth(next, size, bold) > width) { out.push(line); line = w; } else line = next;
    }
    out.push(line);
  }
  return out;
};

type Rgb = [number, number, number];
const col = ([r, g, b]: Rgb) => `${(r / 255).toFixed(3)} ${(g / 255).toFixed(3)} ${(b / 255).toFixed(3)}`;
const esc = (s: string) => sanitize(s).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)').replace(/\n/g, ' ');
const n = (v: number) => (Math.round(v * 100) / 100).toString();

export class PdfDoc {
  private pages: string[][] = [];
  private cur: string[] = [];
  constructor() { this.addPage(); }

  addPage() { this.cur = []; this.pages.push(this.cur); }
  get pageCount() { return this.pages.length; }
  /** Draws on an earlier page (used for "Page x of y" footers). */
  onPage(i: number, fn: () => void) { const keep = this.cur; this.cur = this.pages[i]; fn(); this.cur = keep; }

  /** y is measured from the TOP of the page. */
  text(x: number, y: number, s: string, o: { size?: number; bold?: boolean; color?: Rgb; align?: 'left' | 'right' | 'center'; width?: number; angle?: number } = {}) {
    const size = o.size ?? 10;
    let px = x;
    if (o.align === 'right') px = x + (o.width ?? 0) - textWidth(s, size, o.bold);
    if (o.align === 'center') px = x + ((o.width ?? 0) - textWidth(s, size, o.bold)) / 2;
    const py = PAGE_H - y;
    const a = ((o.angle ?? 0) * Math.PI) / 180;
    const [c, si] = [Math.cos(a), Math.sin(a)];
    this.cur.push(
      `BT /${o.bold ? 'F2' : 'F1'} ${n(size)} Tf ${col(o.color ?? [30, 41, 59])} rg ${n(c)} ${n(si)} ${n(-si)} ${n(c)} ${n(px)} ${n(py)} Tm (${esc(s)}) Tj ET`,
    );
  }
  line(x1: number, y1: number, x2: number, y2: number, color: Rgb = [203, 213, 225], w = 0.7) {
    this.cur.push(`${n(w)} w ${col(color)} RG ${n(x1)} ${n(PAGE_H - y1)} m ${n(x2)} ${n(PAGE_H - y2)} l S`);
  }
  rect(x: number, y: number, w: number, h: number, o: { fill?: Rgb; stroke?: Rgb } = {}) {
    const ops = [`${n(x)} ${n(PAGE_H - y - h)} ${n(w)} ${n(h)} re`];
    if (o.fill) ops.unshift(`${col(o.fill)} rg`);
    if (o.stroke) ops.unshift(`${col(o.stroke)} RG 0.7 w`);
    ops.push(o.fill && o.stroke ? 'B' : o.fill ? 'f' : 'S');
    this.cur.push(ops.join(' '));
  }

  toBuffer(meta: { title?: string; author?: string } = {}): Buffer {
    const objs: string[] = [];
    const add = (body: string) => { objs.push(body); return objs.length; };
    const catalog = add('');           // 1
    const pagesObj = add('');          // 2
    const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    const kids: number[] = [];
    for (const ops of this.pages) {
      const stream = ops.join('\n');
      const content = add(`<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`);
      kids.push(
        add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${content} 0 R >>`),
      );
    }
    objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
    objs[pagesObj - 1] = `<< /Type /Pages /Count ${kids.length} /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] >>`;
    const info = add(`<< /Title (${esc(meta.title ?? '')}) /Author (${esc(meta.author ?? '')}) /Producer (TenderVault) >>`);

    let out = '%PDF-1.4\n';
    const offsets: number[] = [];
    objs.forEach((body, i) => {
      offsets.push(Buffer.byteLength(out, 'latin1'));
      out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    });
    const xref = Buffer.byteLength(out, 'latin1');
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
    offsets.forEach((o) => { out += `${String(o).padStart(10, '0')} 00000 n \n`; });
    out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return Buffer.from(out, 'latin1');
  }
}

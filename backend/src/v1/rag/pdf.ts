import { pathToFileURL } from 'url';
import { AppError } from '../../utils/errors';

export interface PageText {
  /** 1-based page number as shown in a PDF viewer. */
  page: number;
  text: string;
}

export interface ExtractedPdf {
  pageCount: number;
  pages: PageText[];
}

export const MAX_PDF_PAGES = 400;

// Minimal structural types for the parts of pdfjs-dist we use. Avoids depending on
// pdfjs' own type declarations (which differ between major versions).
interface PdfTextItem {
  str?: string;
  hasEOL?: boolean;
}
interface PdfPage {
  getTextContent(): Promise<{ items: PdfTextItem[] }>;
  cleanup(): void;
}
interface PdfDocument {
  numPages: number;
  getPage(n: number): Promise<PdfPage>;
  destroy(): Promise<void>;
}
interface PdfJsModule {
  getDocument(params: Record<string, unknown>): { promise: Promise<PdfDocument> };
}

let pdfjsPromise: Promise<PdfJsModule> | null = null;

/**
 * pdfjs-dist v4+ ships ESM only, while this backend compiles to CommonJS. TypeScript
 * rewrites a plain `import()` into `require()` under `module: CommonJS`, which cannot
 * load ESM, so the native dynamic import is created at runtime instead.
 */
const nativeImport = new Function('specifier', 'return import(specifier)') as (
  specifier: string,
) => Promise<PdfJsModule>;

const loadPdfJs = (): Promise<PdfJsModule> => {
  if (!pdfjsPromise) {
    // The "legacy" build is the one documented for Node.js.
    const resolved = require.resolve('pdfjs-dist/legacy/build/pdf.mjs');
    pdfjsPromise = nativeImport(pathToFileURL(resolved).href).catch((err) => {
      pdfjsPromise = null; // allow a retry on the next request
      throw err;
    });
  }
  return pdfjsPromise;
};

const pageItemsToText = (items: PdfTextItem[]): string => {
  let out = '';
  for (const item of items) {
    if (typeof item.str !== 'string') continue;
    out += item.str;
    if (item.hasEOL) out += '\n';
  }
  return out;
};

/** Collapse spaces/tabs, trim each line, drop runs of blank lines. */
export const normalizePageText = (raw: string): string =>
  raw
    .replace(/\u0000/g, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t\u00a0]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/**
 * Extract text page by page. Page numbers are preserved so that answers can cite them.
 * Throws AppError with a user-presentable message for unreadable/encrypted/scanned files.
 */
export const extractPdfPages = async (data: Buffer): Promise<ExtractedPdf> => {
  const pdfjs = await loadPdfJs();

  let doc: PdfDocument;
  try {
    doc = await pdfjs.getDocument({
      data: new Uint8Array(data), // pdfjs takes ownership of / may detach the buffer
      isEvalSupported: false, // never eval() font programs from untrusted files
      useSystemFonts: false,
      disableFontFace: true,
      verbosity: 0,
    }).promise;
  } catch (err) {
    const name = (err as { name?: string })?.name;
    if (name === 'PasswordException') {
      throw new AppError('This PDF is password-protected. Remove the password and upload it again.', 422);
    }
    throw new AppError('This file could not be read as a valid PDF.', 422);
  }

  try {
    if (doc.numPages > MAX_PDF_PAGES) {
      throw new AppError(
        `This PDF has ${doc.numPages} pages; the maximum supported is ${MAX_PDF_PAGES}.`,
        422,
      );
    }

    const pages: PageText[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      try {
        const content = await page.getTextContent();
        pages.push({ page: n, text: normalizePageText(pageItemsToText(content.items)) });
      } finally {
        page.cleanup();
      }
    }

    const totalChars = pages.reduce((sum, p) => sum + p.text.replace(/\s/g, '').length, 0);
    if (totalChars < 50) {
      throw new AppError(
        'No readable text was found in this PDF. It looks like a scanned/image-only document, ' +
          'which is not supported (OCR is not available). Upload a text-based PDF.',
        422,
      );
    }

    return { pageCount: doc.numPages, pages };
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError('Failed to read text from this PDF. The file may be damaged.', 422);
  } finally {
    await doc.destroy().catch(() => undefined);
  }
};

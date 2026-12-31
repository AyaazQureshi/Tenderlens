import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { extractPdfPages } from '../pdf';
import { chunkPages, unwrapLines, formatPageLabel } from '../chunker';

const fixture = (name: string) => fs.readFileSync(path.join(__dirname, 'fixtures', name));

test('extractPdfPages: returns every page with correct 1-based numbers and unicode text', async () => {
  const { pageCount, pages } = await extractPdfPages(fixture('sample-tender.pdf'));
  assert.equal(pageCount, 6);
  assert.deepEqual(pages.map((p) => p.page), [1, 2, 3, 4, 5, 6]);
  assert.match(pages[0].text, /Notice Inviting Tender/);
  assert.match(pages[1].text, /Eligibility Criteria/);
  assert.match(pages[2].text, /₹2,50,000/); // rupee sign + Indian digit grouping survive
  assert.match(pages[4].text, /70% of the contract value/);
});

test('extractPdfPages: scanned / image-only PDFs are rejected with a clear 422', async () => {
  await assert.rejects(extractPdfPages(fixture('image-only.pdf')), (e: any) => {
    assert.equal(e.statusCode, 422);
    assert.match(e.message, /scanned|image-only/i);
    return true;
  });
});

test('extractPdfPages: password-protected PDFs are rejected with a clear 422', async () => {
  await assert.rejects(extractPdfPages(fixture('encrypted.pdf')), (e: any) => {
    assert.equal(e.statusCode, 422);
    assert.match(e.message, /password/i);
    return true;
  });
});

test('extractPdfPages: corrupt files are rejected with 422, not a crash', async () => {
  await assert.rejects(extractPdfPages(Buffer.from('%PDF-1.4 definitely not a pdf')), (e: any) => {
    assert.equal(e.statusCode, 422);
    return true;
  });
});

test('chunkPages on the real PDF: each topic is attributed to exactly its own page', async () => {
  const { pages } = await extractPdfPages(fixture('sample-tender.pdf'));
  const chunks = chunkPages(pages);

  const pagesOf = (needle: RegExp) => chunks.filter((c) => needle.test(c.text)).map((c) => [c.pageStart, c.pageEnd]);
  assert.deepEqual(pagesOf(/Last date for bid submission/), [[1, 1]]);
  assert.deepEqual(pagesOf(/average annual turnover of at least ₹5 crore/), [[2, 2]]);
  assert.deepEqual(pagesOf(/Earnest Money Deposit \(EMD\) of ₹2,50,000/), [[3, 3]]);
  assert.deepEqual(pagesOf(/Valid ISO 9001:2015 certificate\./), [[4, 4]]);
  assert.deepEqual(pagesOf(/70% of the contract value/), [[5, 5]]);
});

test('chunkPages: sizes respect maxChars, indexes are sequential, ranges are valid', async () => {
  const { pages } = await extractPdfPages(fixture('sample-tender.pdf'));
  for (const maxChars of [300, 600, 1100]) {
    const chunks = chunkPages(pages, { maxChars, overlapChars: 80 });
    chunks.forEach((c, i) => {
      assert.equal(c.index, i);
      assert.ok(c.text.length <= maxChars, `chunk ${i} is ${c.text.length} > ${maxChars}`);
      assert.ok(c.pageStart >= 1 && c.pageEnd <= 6 && c.pageStart <= c.pageEnd);
    });
  }
});

test('chunkPages: no content is lost (every source line appears in some chunk)', async () => {
  const { pages } = await extractPdfPages(fixture('sample-tender.pdf'));
  const chunks = chunkPages(pages, { maxChars: 400, overlapChars: 100 });
  const all = chunks.map((c) => c.text).join('\n').replace(/\s+/g, ' ');
  for (const p of pages) {
    for (const word of p.text.split(/\s+/).filter((w) => w.length > 3)) {
      assert.ok(all.includes(word), `missing "${word}" from page ${p.page}`);
    }
  }
});

test('chunkPages: consecutive chunks overlap and still make progress on long input', () => {
  const longPage = Array.from({ length: 200 }, (_, i) => `Clause ${i}. The bidder shall comply with requirement number ${i}.`).join('\n');
  const chunks = chunkPages([{ page: 1, text: longPage }], { maxChars: 500, overlapChars: 120 });
  assert.ok(chunks.length > 5);
  for (let i = 1; i < chunks.length; i++) {
    const prevLast = chunks[i - 1].text.split('\n').pop()!;
    assert.ok(chunks[i].text.includes(prevLast), `chunk ${i} should repeat the tail of chunk ${i - 1}`);
  }
});

test('chunkPages: a clause spanning a page break reports both pages', () => {
  const chunks = chunkPages(
    [
      { page: 7, text: 'The EMD shall be paid by demand draft drawn in favour of the Department' },
      { page: 8, text: 'payable at Mumbai and valid for ninety days.' },
    ],
    { maxChars: 1000 },
  );
  assert.equal(chunks.length, 1);
  assert.equal(chunks[0].pageStart, 7);
  assert.equal(chunks[0].pageEnd, 8);
  assert.equal(formatPageLabel(chunks[0].pageStart, chunks[0].pageEnd), 'Pages 7–8');
});

test('chunkPages: a completed page is NOT merged with the next page (keeps citations precise)', () => {
  const page1 = 'Section 3: EMD\n3.1 The EMD is Rs 2,50,000 payable by demand draft.';
  const page2 = 'Section 4: Documents\n4.1 Submit the GST certificate with the bid.';
  const chunks = chunkPages([{ page: 3, text: page1 }, { page: 4, text: page2 }], { maxChars: 1100 });
  assert.deepEqual(chunks.map((c) => [c.pageStart, c.pageEnd]), [[3, 3], [4, 4]]);
});

test('chunkPages: a single over-long line is split without exceeding maxChars', () => {
  const huge = 'word '.repeat(2000).trim();
  const chunks = chunkPages([{ page: 1, text: huge }], { maxChars: 500, overlapChars: 0 });
  assert.ok(chunks.length >= 20);
  assert.ok(chunks.every((c) => c.text.length <= 500));
});

test('chunkPages: empty / whitespace-only input yields no chunks', () => {
  assert.deepEqual(chunkPages([]), []);
  assert.deepEqual(chunkPages([{ page: 1, text: '   ' }]), []);
});

test('unwrapLines joins layout-wrapped lines but keeps list items and headings apart', () => {
  assert.deepEqual(
    unwrapLines(['3.1 The bidder shall furnish an EMD of Rs. 5 lakh along with', 'the bid.', '3.2 Exempt units are listed below:', '(a) MSME']),
    ['3.1 The bidder shall furnish an EMD of Rs. 5 lakh along with the bid.', '3.2 Exempt units are listed below:', '(a) MSME'],
  );
});

test('formatPageLabel', () => {
  assert.equal(formatPageLabel(4, 4), 'Page 4');
  assert.equal(formatPageLabel(4, 5), 'Pages 4–5');
});

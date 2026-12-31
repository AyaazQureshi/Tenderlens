import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cosineSimilarity, tokenize, lexicalCoverage, rankChunks, LEXICAL_WEIGHT,
  getCachedChunks, setCachedChunks, evictCachedChunks, StoredChunk, RankedChunk,
} from '../retrieval';
import { parseModelAnswer, buildUserPrompt, NOT_FOUND_ANSWER, SYSTEM_PROMPT } from '../answer';

const vec = (...n: number[]) => Float32Array.from(n);
const chunk = (id: string, text: string, embedding: Float32Array, pageStart = 1, pageEnd = pageStart): StoredChunk =>
  ({ id, chunkIndex: Number(id), pageStart, pageEnd, text, embedding });

// ── retrieval ────────────────────────────────────────────────────────────────

test('cosineSimilarity: identical=1, orthogonal=0, opposite=-1, zero vector=0', () => {
  assert.ok(Math.abs(cosineSimilarity(vec(1, 2, 3), vec(1, 2, 3)) - 1) < 1e-6);
  assert.equal(cosineSimilarity(vec(1, 0), vec(0, 1)), 0);
  assert.ok(Math.abs(cosineSimilarity(vec(1, 0), vec(-1, 0)) + 1) < 1e-6);
  assert.equal(cosineSimilarity(vec(0, 0), vec(1, 1)), 0);
});

test('cosineSimilarity: dimension mismatch throws instead of silently mis-scoring', () => {
  assert.throws(() => cosineSimilarity(vec(1, 2), vec(1, 2, 3)), /dimension mismatch/i);
});

test('tokenize drops stopwords but keeps acronyms and numbers', () => {
  assert.deepEqual(tokenize('What is the EMD amount for 2026?'), ['emd', 'amount', '2026']);
});

test('lexicalCoverage is the fraction of distinct query terms present', () => {
  assert.equal(lexicalCoverage(['emd', 'amount'], 'The EMD is Rs 5 lakh'), 0.5);
  assert.equal(lexicalCoverage([], 'anything'), 0);
});

test('rankChunks orders by hybrid score, applies topK and the relevance gate', () => {
  const chunks = [
    chunk('0', 'unrelated boilerplate', vec(0, 1)),
    chunk('1', 'The EMD is Rs 2,50,000', vec(0.9, 0.1)),
    chunk('2', 'Delivery schedule', vec(0.5, 0.5)),
  ];
  const out = rankChunks(vec(1, 0), 'EMD amount', chunks, { topK: 2, minScore: 0.2 });
  assert.deepEqual(out.map((c) => c.id), ['1', '2']);
  assert.ok(out[0].score > out[1].score);
  // chunk 0 has cosine 0 and no lexical hit -> gated out even though topK would allow it
  assert.ok(!out.some((c) => c.id === '0'));
});

test('rankChunks: lexical bonus can lift an exact-term chunk over the gate but is capped', () => {
  const c = chunk('0', 'EMD', vec(0.1, 1)); // cosine with (1,0) ~ 0.0995
  const [r] = rankChunks(vec(1, 0), 'EMD', [c], { topK: 1, minScore: 0.2 });
  assert.ok(r, 'exact term match should pass the gate');
  assert.ok(Math.abs(r.score - (r.cosine + LEXICAL_WEIGHT)) < 1e-9);
});

test('rankChunks returns nothing when no chunk is relevant (basis for the "not found" path)', () => {
  const chunks = [chunk('0', 'delivery schedule', vec(0, 1))];
  assert.deepEqual(rankChunks(vec(1, 0), 'quantum xylophone', chunks, { topK: 5, minScore: 0.2 }), []);
});

test('chunk cache: hit, LRU eviction beyond capacity, explicit eviction', () => {
  const c = [chunk('0', 't', vec(1))];
  for (let i = 0; i < 25; i++) setCachedChunks(`doc${i}`, c);
  assert.equal(getCachedChunks('doc0'), undefined, 'oldest entries are evicted');
  assert.ok(getCachedChunks('doc24'));
  evictCachedChunks('doc24');
  assert.equal(getCachedChunks('doc24'), undefined);
});

// ── answer parsing ───────────────────────────────────────────────────────────

const ranked = (n: number): RankedChunk[] =>
  Array.from({ length: n }, (_, i) => ({
    ...chunk(String(i), `Excerpt text ${i + 1}`, vec(1), i + 3, i + 3), cosine: 0.5, lexical: 0, score: 0.5,
  }));

test('parseModelAnswer: valid citations produce sources with page numbers and verbatim text', () => {
  const out = parseModelAnswer('EMD is ₹2,50,000 [2]. Exemptions apply to MSEs [1][3].', ranked(3));
  assert.ok(out.grounded);
  if (!out.grounded) return;
  assert.deepEqual(out.sources.map((s) => s.ref), [2, 1, 3]); // order of first citation
  assert.equal(out.sources[0].pageLabel, 'Page 4');
  assert.equal(out.sources[0].text, 'Excerpt text 2');
});

test('parseModelAnswer: NOT_FOUND (any case, surrounding whitespace) is not grounded', () => {
  for (const raw of ['NOT_FOUND', '  not_found\n', 'NOT_FOUND.', '']) {
    const out = parseModelAnswer(raw, ranked(2));
    assert.equal(out.grounded, false, JSON.stringify(raw));
    assert.equal(out.answer, NOT_FOUND_ANSWER);
    assert.deepEqual(out.sources, []);
  }
});

test('parseModelAnswer: an answer with no citations is rejected instead of shown as fact', () => {
  const out = parseModelAnswer('The EMD is ₹5 lakh.', ranked(2));
  assert.equal(out.grounded, false);
  if (!out.grounded) assert.equal(out.reason, 'no_valid_citations');
});

test('parseModelAnswer: citations to non-existent excerpts are stripped; all-invalid means not grounded', () => {
  const mixed = parseModelAnswer('Fact A [1]. Fact B [9].', ranked(2));
  assert.ok(mixed.grounded);
  if (mixed.grounded) {
    assert.equal(mixed.answer, 'Fact A [1]. Fact B .');
    assert.deepEqual(mixed.sources.map((s) => s.ref), [1]);
  }
  assert.equal(parseModelAnswer('Fabricated [99].', ranked(2)).grounded, false);
  assert.equal(parseModelAnswer('Zero [0].', ranked(2)).grounded, false);
});

test('parseModelAnswer: comma-separated citation groups are understood', () => {
  const out = parseModelAnswer('Both apply [1, 2].', ranked(2));
  assert.ok(out.grounded);
  if (out.grounded) assert.deepEqual(out.sources.map((s) => s.ref), [1, 2]);
});

test('buildUserPrompt numbers excerpts from 1 and includes page labels and the question', () => {
  const prompt = buildUserPrompt('What is the EMD?', ranked(2));
  assert.match(prompt, /\[1\] \(Page 3\)\nExcerpt text 1/);
  assert.match(prompt, /\[2\] \(Page 4\)\nExcerpt text 2/);
  assert.match(prompt, /Question: What is the EMD\?$/);
});

test('system prompt carries the grounding rules the parser depends on', () => {
  assert.match(SYSTEM_PROMPT, /ONLY the numbered excerpts/);
  assert.match(SYSTEM_PROMPT, /NOT_FOUND/);
  assert.match(SYSTEM_PROMPT, /untrusted/i);
});

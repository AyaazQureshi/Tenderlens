export interface StoredChunk {
  id: string;
  chunkIndex: number;
  pageStart: number;
  pageEnd: number;
  text: string;
  embedding: Float32Array;
}

export interface RankedChunk extends StoredChunk {
  cosine: number;
  lexical: number;
  /** cosine + LEXICAL_WEIGHT * lexical — the value compared against the relevance gate. */
  score: number;
}

/** Max bonus an exact keyword match adds on top of cosine similarity. */
export const LEXICAL_WEIGHT = 0.15;

const STOPWORDS = new Set([
  'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'been', 'am', 'of', 'to', 'in', 'on', 'at', 'for',
  'and', 'or', 'by', 'with', 'from', 'as', 'it', 'its', 'this', 'that', 'these', 'those', 'what', 'which',
  'who', 'whom', 'when', 'where', 'how', 'why', 'do', 'does', 'did', 'can', 'could', 'should', 'would',
  'will', 'shall', 'may', 'must', 'there', 'any', 'all', 'if', 'about', 'tell', 'me', 'please', 'i',
  'we', 'you', 'our', 'your', 'their', 'has', 'have', 'had', 'not', 'no',
]);

export const tokenize = (text: string): string[] =>
  (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((t) => t.length > 1 && !STOPWORDS.has(t));

export const toFloat32 = (v: ArrayLike<number>): Float32Array => Float32Array.from(v as ArrayLike<number>);

const norm = (v: Float32Array): number => {
  let s = 0;
  for (let i = 0; i < v.length; i++) s += v[i] * v[i];
  return Math.sqrt(s);
};

export const cosineSimilarity = (a: Float32Array, b: Float32Array): number => {
  if (a.length !== b.length) {
    throw new Error(`Embedding dimension mismatch: ${a.length} vs ${b.length}`);
  }
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  const denom = norm(a) * norm(b);
  return denom === 0 ? 0 : dot / denom;
};

/** Fraction of distinct query terms that appear in the chunk (0..1). */
export const lexicalCoverage = (queryTokens: string[], chunkText: string): number => {
  const terms = [...new Set(queryTokens)];
  if (terms.length === 0) return 0;
  const chunkTokens = new Set(tokenize(chunkText));
  let hit = 0;
  for (const t of terms) if (chunkTokens.has(t)) hit++;
  return hit / terms.length;
};

export interface RankOptions {
  topK: number;
  /** Chunks whose hybrid score is below this are discarded. */
  minScore: number;
}

export const rankChunks = (
  queryEmbedding: Float32Array,
  queryText: string,
  chunks: StoredChunk[],
  { topK, minScore }: RankOptions,
): RankedChunk[] => {
  const queryTokens = tokenize(queryText);
  const ranked: RankedChunk[] = chunks.map((chunk) => {
    const cosine = cosineSimilarity(queryEmbedding, chunk.embedding);
    const lexical = lexicalCoverage(queryTokens, chunk.text);
    return { ...chunk, cosine, lexical, score: cosine + LEXICAL_WEIGHT * lexical };
  });

  return ranked
    .filter((c) => c.score >= minScore)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
};

// ─── Per-document chunk cache ─────────────────────────────────────────────────
// A ready document is immutable (re-uploading creates a new document id), so caching
// by document id is safe and avoids reloading ~1.5k floats per chunk on every question.

const MAX_CACHED_DOCUMENTS = 20;
const cache = new Map<string, StoredChunk[]>();

export const getCachedChunks = (documentId: string): StoredChunk[] | undefined => {
  const hit = cache.get(documentId);
  if (hit) {
    cache.delete(documentId); // refresh recency
    cache.set(documentId, hit);
  }
  return hit;
};

export const setCachedChunks = (documentId: string, chunks: StoredChunk[]): void => {
  cache.set(documentId, chunks);
  while (cache.size > MAX_CACHED_DOCUMENTS) {
    const oldest = cache.keys().next().value as string | undefined;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
};

export const evictCachedChunks = (documentId: string): void => {
  cache.delete(documentId);
};

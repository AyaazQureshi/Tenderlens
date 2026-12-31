/**
 * Test doubles for the RAG tests. NOTHING in here is used by production code.
 *
 *  - FakePrisma: a small in-memory stand-in for the Prisma models the RAG feature touches.
 *    It does NOT emulate MongoDB (no replica-set/transaction/index semantics).
 *  - startOpenAiStub(): a local HTTP server speaking the two OpenAI endpoints we call
 *    (/v1/embeddings and /v1/chat/completions). Its "embeddings" are hashed bag-of-words
 *    vectors and its "chat model" is a trivial extractive function. It verifies that our
 *    client sends well-formed requests; it says nothing about real model quality.
 */
import http from 'http';
import { AddressInfo } from 'net';
import { randomBytes } from 'crypto';

const newId = () => randomBytes(12).toString('hex');

type Row = Record<string, any>;

const matches = (row: Row, where: Row = {}) =>
  Object.entries(where).every(([k, v]) => (v && typeof v === 'object' && 'in' in v ? v.in.includes(row[k]) : row[k] === v));

const pick = (row: Row, select?: Row) => {
  if (!select) return { ...row };
  const out: Row = {};
  for (const [k, on] of Object.entries(select)) if (on) out[k] = row[k];
  return out;
};

class Table {
  rows: Row[] = [];
  constructor(
    private unique: string[] = [],
    private defaults: () => Row = () => ({}),
  ) {}

  private checkUnique(data: Row) {
    for (const key of this.unique) {
      if (this.rows.some((r) => r[key] === data[key])) {
        const err: any = new Error(`Unique constraint failed on ${key}`);
        err.code = 'P2002';
        throw err;
      }
    }
  }

  async create({ data, select }: { data: Row; select?: Row }) {
    const now = new Date();
    const row = { id: newId(), createdAt: now, updatedAt: now, ...this.defaults(), ...data };
    this.checkUnique(row);
    this.rows.push(row);
    return pick(row, select);
  }
  async createMany({ data }: { data: Row[] }) {
    for (const d of data) await this.create({ data: d });
    return { count: data.length };
  }
  async findUnique({ where, select }: { where: Row; select?: Row }) {
    const row = this.rows.find((r) => matches(r, where));
    return row ? pick(row, select) : null;
  }
  async findMany({ where, orderBy, select }: { where?: Row; orderBy?: Row; select?: Row } = {}) {
    let rows = this.rows.filter((r) => matches(r, where));
    if (orderBy) {
      const [k, dir] = Object.entries(orderBy)[0] as [string, string];
      rows = [...rows].sort((a, b) => (a[k] - b[k]) * (dir === 'desc' ? -1 : 1));
    }
    return rows.map((r) => pick(r, select));
  }
  async count({ where }: { where?: Row } = {}) {
    return this.rows.filter((r) => matches(r, where)).length;
  }
  async updateMany({ where, data }: { where?: Row; data: Row }) {
    let count = 0;
    for (const r of this.rows) {
      if (matches(r, where)) {
        Object.assign(r, data, { updatedAt: new Date() });
        count++;
      }
    }
    return { count };
  }
  async deleteMany({ where }: { where?: Row } = {}) {
    const before = this.rows.length;
    this.rows = this.rows.filter((r) => !matches(r, where));
    return { count: before - this.rows.length };
  }
}

export const createFakePrisma = () => ({
  user: new Table(['id']),
  tender: new Table(['id']),
  tenderDocument: new Table(['tenderId'], () => ({ chunkCount: 0, status: 'processing', errorMessage: null })),
  tenderDocumentFile: new Table(['documentId']),
  tenderDocumentChunk: new Table(),
});
export type FakePrisma = ReturnType<typeof createFakePrisma>;

// ─── OpenAI stub ──────────────────────────────────────────────────────────────

export const EMBED_DIM = 256;

const STOP = new Set(['the', 'a', 'an', 'of', 'to', 'in', 'is', 'are', 'what', 'and', 'for', 'be', 'by', 'on', 'or', 'with']);
const words = (s: string) => (s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => !STOP.has(w));

const hashWord = (w: string) => {
  let h = 2166136261;
  for (let i = 0; i < w.length; i++) h = Math.imul(h ^ w.charCodeAt(i), 16777619);
  return Math.abs(h) % EMBED_DIM;
};

export const hashEmbedding = (text: string): number[] => {
  const v = new Array(EMBED_DIM).fill(0);
  for (const w of words(text)) v[hashWord(w)] += 1;
  const n = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
  return v.map((x) => x / n);
};

export interface OpenAiStub {
  baseUrl: string;
  close(): Promise<void>;
  /** Every request the stub received (path + parsed JSON body + auth header). */
  requests: { path: string; body: any; auth: string | undefined }[];
  /** When set, the next embeddings calls fail with this HTTP status. */
  failEmbeddingsWith: number | null;
  /** When set, chat calls fail with this HTTP status. */
  failChatWith: number | null;
  /** Reverse the order of returned embedding items (the client must re-sort by index). */
  shuffleEmbeddings: boolean;
  chatCalls(): number;
}

/** Trivial extractive "model": quotes the excerpt sentence sharing most words with the question. */
const fakeChat = (messages: { role: string; content: string }[]): string => {
  const user = messages.find((m) => m.role === 'user')!.content;
  const question = user.split('\nQuestion: ').pop()!;

  // Test-only switches to drive the response parser branches.
  if (question.includes('FORCE_NOT_FOUND')) return 'NOT_FOUND';
  if (question.includes('FORCE_UNCITED')) return 'The tender says something with no citation at all.';
  if (question.includes('FORCE_BADCITE')) return 'Fabricated claim [99].';

  const excerpts = [...user.matchAll(/\[(\d+)\] \(([^)]*)\)\n([\s\S]*?)(?=\n\n\[\d+\] \(|\n\nQuestion: )/g)];
  const qWords = new Set(words(question));
  let best: { n: string; sentence: string; hits: number } | null = null;
  for (const [, n, , body] of excerpts) {
    for (const sentence of body.split(/\n|(?<=[.;])\s+/)) {
      const hits = words(sentence).filter((w) => qWords.has(w)).length;
      if (hits > (best?.hits ?? 0)) best = { n, sentence: sentence.trim(), hits };
    }
  }
  return best ? `${best.sentence} [${best.n}]` : 'NOT_FOUND';
};

export const startOpenAiStub = async (): Promise<OpenAiStub> => {
  let chatCalls = 0;
  const stub: OpenAiStub = {
    baseUrl: '',
    requests: [],
    failEmbeddingsWith: null,
    failChatWith: null,
    shuffleEmbeddings: false,
    chatCalls: () => chatCalls,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };

  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
      const path = req.url ?? '';
      stub.requests.push({ path, body, auth: req.headers.authorization });

      const send = (status: number, payload: unknown) => {
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(payload));
      };
      const fail = (status: number) =>
        send(status, { error: { message: 'Incorrect API key provided: sk-secret-123456', type: 'x', code: 'x' } });

      if (path.endsWith('/embeddings')) {
        if (stub.failEmbeddingsWith) return fail(stub.failEmbeddingsWith);
        const inputs: string[] = body.input;
        let data = inputs.map((t, index) => ({ object: 'embedding', index, embedding: hashEmbedding(t) }));
        if (stub.shuffleEmbeddings) data = data.reverse();
        return send(200, { object: 'list', data, model: body.model, usage: { prompt_tokens: 1, total_tokens: 1 } });
      }
      if (path.endsWith('/chat/completions')) {
        chatCalls++;
        if (stub.failChatWith) return fail(stub.failChatWith);
        return send(200, {
          id: 'chatcmpl-test',
          object: 'chat.completion',
          created: 0,
          model: body.model,
          choices: [{ index: 0, message: { role: 'assistant', content: fakeChat(body.messages) }, finish_reason: 'stop' }],
        });
      }
      return send(404, { error: { message: 'not found' } });
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  stub.baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
  return stub;
};

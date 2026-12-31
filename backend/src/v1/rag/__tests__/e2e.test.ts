/**
 * End-to-end test of "Ask This Tender" through the real Express app:
 *   JWT auth -> multer -> PDF parsing -> chunking -> embedding calls -> storage ->
 *   retrieval -> chat call -> citation validation -> HTTP response shape.
 *
 * What is REAL here: the app, routes, auth middleware, multer, pdfjs, chunker, services,
 *   retrieval math, answer parser, and the official `openai` SDK making HTTP calls.
 * What is FAKED (see testkit.ts): the database (in-memory, not MongoDB) and the OpenAI
 *   API itself (a local stub with hashed bag-of-words embeddings and a trivial extractive
 *   "model"). So this proves the wiring, authorization and failure handling — it does NOT
 *   prove MongoDB behaviour or real-model answer quality.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { AddressInfo } from 'net';
import { SignJWT } from 'jose';
import { createFakePrisma, startOpenAiStub, FakePrisma, OpenAiStub } from './testkit';

const SECRET = 'test-secret-for-e2e';
const fixture = (n: string) => fs.readFileSync(path.join(__dirname, 'fixtures', n));

let fake: FakePrisma;
let stub: OpenAiStub;
let server: http.Server;
let base: string;
let removeTenderDocument: (tenderId: string) => Promise<void>;
let toSafeAiError: (e: unknown, a: 'embedding' | 'answering') => Error;

const tokens: Record<string, string> = {};
const ids = { owner: '', owner2: '', owner3: '', owner4: '', vendor1: '', vendor2: '', vendor3: '', admin: '' };
const T = { main: '', other: '', invalid: '', rate: '', shuffle: '', fail: '' }; // tender ids

const oid = () => crypto.randomBytes(12).toString('hex');

before(async () => {
  stub = await startOpenAiStub();
  Object.assign(process.env, {
    DATABASE_URL: 'mongodb://fake-never-connected/test',
    USER_ACCESS_SECRET: SECRET,
    CLOUDINARY_CLOUD_NAME: 'x',
    CLOUDINARY_API_KEY: 'x',
    CLOUDINARY_API_SECRET: 'x',
    OPENAI_API_KEY: 'test-key',
    OPENAI_BASE_URL: stub.baseUrl,
    OPENAI_EMBEDDING_MODEL: 'text-embedding-3-small',
    OPENAI_CHAT_MODEL: 'gpt-4o-mini',
    RAG_MIN_SIMILARITY: '0.2',
  });

  // `bcrypt` is a native module used only for password hashing by the auth/user routes,
  // which these tests never call. Where its prebuilt binary doesn't match the host OS
  // (e.g. node_modules installed on Windows, tests run on Linux) merely importing it
  // throws, so replace it with an inert stub. Irrelevant to the RAG code paths under test.
  const bcryptPath = require.resolve('bcrypt');
  require.cache[bcryptPath] = {
    id: bcryptPath,
    filename: bcryptPath,
    loaded: true,
    exports: { hash: async () => 'stub', compare: async () => false },
  } as unknown as NodeJS.Module;

  // Swap the real Prisma client for the in-memory fake BEFORE anything imports it.
  fake = createFakePrisma();
  const prismaPath = require.resolve(path.resolve(__dirname, '../../../prisma'));
  require.cache[prismaPath] = {
    id: prismaPath,
    filename: prismaPath,
    loaded: true,
    exports: { __esModule: true, default: fake },
  } as unknown as NodeJS.Module;

  const { default: app } = require('../../../app');
  ({ removeTenderDocument } = require('../../services/tenderDocument.service'));
  ({ toSafeAiError } = require('../llm'));

  const roles: Record<keyof typeof ids, string> = {
    owner: 'company', owner2: 'company', owner3: 'company', owner4: 'company',
    vendor1: 'vendor', vendor2: 'vendor', vendor3: 'vendor', admin: 'admin',
  };
  for (const name of Object.keys(roles) as (keyof typeof ids)[]) {
    ids[name] = oid();
    await fake.user.create({ data: { id: ids[name], name, email: `${name}@t.test`, role: roles[name] } });
    tokens[name] = await new SignJWT({ id: ids[name] })
      .setProtectedHeader({ alg: 'HS256' })
      .setExpirationTime('1h')
      .sign(new TextEncoder().encode(SECRET));
  }

  const mk = async (key: keyof typeof T, owner: keyof typeof ids, status = 'draft') => {
    T[key] = oid();
    await fake.tender.create({ data: { id: T[key], title: key, companyId: ids[owner], status } });
  };
  await mk('main', 'owner');
  await mk('other', 'owner2', 'open');
  await mk('invalid', 'owner3');
  await mk('rate', 'owner4');
  await mk('shuffle', 'owner2', 'open');
  await mk('fail', 'owner2', 'open');

  server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
});

after(async () => {
  await new Promise((r) => server.close(r));
  await stub.close();
});

// ─── helpers ──────────────────────────────────────────────────────────────────

const api = async (method: string, url: string, who?: string, body?: unknown) => {
  const res = await fetch(base + url, {
    method,
    headers: {
      ...(who ? { Authorization: `Bearer ${tokens[who]}` } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* binary body */ }
  return { status: res.status, json, headers: res.headers, raw: text };
};

const upload = async (
  tenderId: string,
  who: string,
  bytes: Buffer | Uint8Array,
  { name = 'tender.pdf', type = 'application/pdf', field = 'file' } = {},
) => {
  const form = new FormData();
  form.append(field, new Blob([new Uint8Array(bytes)], { type }), name);
  const res = await fetch(`${base}/tenders/${tenderId}/document`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokens[who]}` },
    body: form,
  });
  return { status: res.status, json: (await res.json()) as any };
};

const waitForStatus = async (tenderId: string, who: string, want: string, ms = 8000) => {
  const start = Date.now();
  for (;;) {
    const r = await api('GET', `/tenders/${tenderId}/document`, who);
    if (r.json?.data?.status === want) return r.json.data;
    if (Date.now() - start > ms) throw new Error(`timed out waiting for "${want}", last: ${JSON.stringify(r.json)}`);
    await new Promise((r) => setTimeout(r, 50));
  }
};

const ask = (tenderId: string, who: string, question: unknown) =>
  api('POST', `/tenders/${tenderId}/ask`, who, { question });

const setTenderStatus = (id: string, status: string) => fake.tender.updateMany({ where: { id }, data: { status } });

// ─── authentication ───────────────────────────────────────────────────────────

test('every RAG endpoint requires authentication', async () => {
  for (const [m, u] of [
    ['GET', `/tenders/${T.main}/document`],
    ['POST', `/tenders/${T.main}/document`],
    ['DELETE', `/tenders/${T.main}/document`],
    ['GET', `/tenders/${T.main}/document/file`],
    ['POST', `/tenders/${T.main}/ask`],
  ]) {
    const r = await api(m, u);
    assert.equal(r.status, 401, `${m} ${u}`);
  }
});

// ─── upload + processing happy path ───────────────────────────────────────────

test('owner uploads a PDF: 202, then background processing reaches "ready" with real page/chunk counts', async () => {
  const before = stub.requests.length;
  const r = await upload(T.main, 'owner', fixture('sample-tender.pdf'));
  assert.equal(r.status, 202);
  assert.equal(r.json.data.status, 'processing');
  assert.equal(r.json.data.fileName, 'tender.pdf');
  assert.equal(r.json.data.pageCount, 6);
  assert.equal('file' in r.json.data, false, 'response must never include file bytes');

  const doc = await waitForStatus(T.main, 'owner', 'ready');
  assert.equal(doc.chunkCount, 6);

  const embedReqs = stub.requests.slice(before).filter((q) => q.path.endsWith('/embeddings'));
  assert.ok(embedReqs.length >= 1);
  assert.equal(embedReqs[0].auth, 'Bearer test-key');
  assert.equal(embedReqs[0].body.model, 'text-embedding-3-small');
  assert.equal(embedReqs[0].body.input.length, 6);

  const stored = fake.tenderDocumentChunk.rows;
  assert.equal(stored.length, 6);
  assert.deepEqual(stored.map((c) => [c.pageStart, c.pageEnd]), [[1, 1], [2, 2], [3, 3], [4, 4], [5, 5], [6, 6]]);
  assert.ok(stored.every((c) => c.embedding.length === 256 && c.tenderId === T.main));
});

// ─── authorization matrix ─────────────────────────────────────────────────────

test('draft tender: outsiders get 404 on every document endpoint (existence not revealed)', async () => {
  for (const who of ['vendor1', 'owner2']) {
    assert.equal((await api('GET', `/tenders/${T.main}/document`, who)).status, 404, `${who} GET`);
    assert.equal((await api('GET', `/tenders/${T.main}/document/file`, who)).status, 404, `${who} file`);
    assert.equal((await ask(T.main, who, 'How much earnest money deposit?')).status, 404, `${who} ask`);
    assert.equal((await upload(T.main, who, fixture('sample-tender.pdf'))).status, 404, `${who} upload`);
    assert.equal((await api('DELETE', `/tenders/${T.main}/document`, who)).status, 404, `${who} delete`);
  }
});

test('draft tender: admin can read and ask', async () => {
  assert.equal((await api('GET', `/tenders/${T.main}/document`, 'admin')).status, 200);
  assert.equal((await ask(T.main, 'admin', 'How much earnest money deposit must the bidder furnish?')).status, 200);
});

test('open tender: vendors can read/ask/download but cannot upload or delete (403)', async () => {
  await setTenderStatus(T.main, 'open');
  assert.equal((await api('GET', `/tenders/${T.main}/document`, 'vendor1')).json.data.status, 'ready');
  assert.equal((await api('GET', `/tenders/${T.main}/document/file`, 'vendor1')).status, 200);
  assert.equal((await upload(T.main, 'vendor1', fixture('sample-tender.pdf'))).status, 403);
  assert.equal((await api('DELETE', `/tenders/${T.main}/document`, 'vendor1')).status, 403);
  // a different company is also just an outsider
  assert.equal((await upload(T.main, 'owner2', fixture('sample-tender.pdf'))).status, 403);
  assert.equal((await api('DELETE', `/tenders/${T.main}/document`, 'admin')).status, 403, 'admin reads but does not manage');
  assert.equal(fake.tenderDocument.rows.filter((d) => d.tenderId === T.main).length, 1, 'nothing was changed');
});

test('closed/awarded tender: owner can no longer replace the document; cancelled is hidden from outsiders', async () => {
  await setTenderStatus(T.main, 'closed');
  assert.equal((await upload(T.main, 'owner', fixture('sample-tender.pdf'))).status, 400);
  assert.equal((await api('GET', `/tenders/${T.main}/document`, 'vendor1')).status, 200);
  await setTenderStatus(T.main, 'cancelled');
  assert.equal((await api('GET', `/tenders/${T.main}/document`, 'vendor1')).status, 404);
  assert.equal((await api('GET', `/tenders/${T.main}/document`, 'owner')).status, 200);
  await setTenderStatus(T.main, 'open');
});

test('malformed or unknown tender ids return 404, not a 500', async () => {
  assert.equal((await api('GET', '/tenders/not-an-object-id/document', 'owner')).status, 404);
  assert.equal((await ask('zzz', 'owner', 'any question here')).status, 404);
  assert.equal((await api('GET', `/tenders/${oid()}/document`, 'owner')).status, 404);
});

// ─── asking questions ─────────────────────────────────────────────────────────

test('ask: grounded answer carries source page numbers and verbatim supporting text', async () => {
  const before = stub.requests.length;
  const r = await ask(T.main, 'vendor1', 'How much earnest money deposit must the bidder furnish?');
  assert.equal(r.status, 200);
  const d = r.json.data;
  assert.equal(d.grounded, true);
  assert.match(d.answer, /2,50,000/);
  assert.ok(d.sources.length >= 1);
  assert.equal(d.sources[0].pageStart, 3);
  assert.equal(d.sources[0].pageLabel, 'Page 3');
  assert.match(d.sources[0].text, /Earnest Money Deposit \(EMD\) of ₹2,50,000/);
  assert.ok(d.answer.includes(`[${d.sources[0].ref}]`), 'answer text references its source marker');

  // what we actually sent to the "LLM"
  const chat = stub.requests.slice(before).find((q) => q.path.endsWith('/chat/completions'))!;
  assert.equal(chat.body.model, 'gpt-4o-mini');
  assert.equal(chat.body.temperature, 0);
  assert.equal(chat.body.messages[0].role, 'system');
  assert.match(chat.body.messages[0].content, /ONLY the numbered excerpts/);
  assert.match(chat.body.messages[1].content, /^Excerpts:\n\n\[1\] \(Page \d/);
  assert.match(chat.body.messages[1].content, /Question: How much earnest money/);
  const embedQ = stub.requests.slice(before).find((q) => q.path.endsWith('/embeddings'))!;
  assert.equal(embedQ.body.model, 'text-embedding-3-small', 'question embedded with the document\'s model');
});

test('ask: each topic is answered from the right page', async () => {
  const cases: [string, number][] = [
    ['Which turnover is required from bidders in the last three financial years?', 2],
    ['What documents must be uploaded with the technical bid?', 4],
    ['How is payment released in milestones after delivery?', 5],
    ['What is the last date for bid submission?', 1],
  ];
  for (const [q, page] of cases) {
    const r = await ask(T.main, 'vendor2', q);
    assert.equal(r.json.data.grounded, true, q);
    assert.equal(r.json.data.sources[0].pageStart, page, q);
  }
});

test('ask: no relevant passages -> honest "not found" WITHOUT calling the LLM', async () => {
  const chatBefore = stub.chatCalls();
  const r = await ask(T.main, 'vendor1', 'Quantum entanglement xylophone');
  assert.equal(r.status, 200);
  assert.equal(r.json.data.grounded, false);
  assert.equal(r.json.data.reason, 'no_relevant_passages');
  assert.deepEqual(r.json.data.sources, []);
  assert.match(r.json.data.answer, /couldn't find this in the uploaded tender document/i);
  assert.equal(stub.chatCalls(), chatBefore, 'no LLM call may be made when nothing relevant was retrieved');
});

test('ask: LLM says NOT_FOUND -> not grounded, no sources, no invented answer', async () => {
  const r = await ask(T.main, 'vendor1', 'FORCE_NOT_FOUND earnest money deposit');
  assert.equal(r.json.data.grounded, false);
  assert.equal(r.json.data.reason, 'not_stated_in_excerpts');
  assert.deepEqual(r.json.data.sources, []);
});

test('ask: an uncited or wrongly-cited LLM answer is withheld rather than presented as fact', async () => {
  for (const marker of ['FORCE_UNCITED', 'FORCE_BADCITE']) {
    const r = await ask(T.main, 'vendor1', `${marker} earnest money deposit`);
    assert.equal(r.json.data.grounded, false, marker);
    assert.equal(r.json.data.reason, 'no_valid_citations', marker);
    assert.doesNotMatch(r.json.data.answer, /Fabricated|no citation at all/);
  }
});

test('ask: input validation', async () => {
  assert.equal((await ask(T.main, 'vendor1', 'a')).status, 400);
  assert.equal((await ask(T.main, 'vendor1', '   ')).status, 400);
  assert.equal((await ask(T.main, 'vendor1', 'x'.repeat(501))).status, 400);
  assert.equal((await api('POST', `/tenders/${T.main}/ask`, 'vendor1', {})).status, 400);
});

test('ask: tender without a document -> 404 with a clear message', async () => {
  const r = await ask(T.other, 'vendor1', 'What is the EMD amount here?');
  assert.equal(r.status, 404);
  assert.match(r.json.message, /No document has been uploaded/);
});

test('ask: document still processing -> 409', async () => {
  await fake.tenderDocument.create({
    data: { tenderId: T.rate, uploadedById: ids.owner4, fileName: 'x.pdf', sizeBytes: 1, sha256: 'x', pageCount: 1, embeddingModel: 'm', status: 'processing' },
  });
  await setTenderStatus(T.rate, 'open');
  const r = await ask(T.rate, 'vendor1', 'What is the EMD amount here?');
  assert.equal(r.status, 409);
  assert.match(r.json.message, /still being processed/);
});

test('a document stuck in "processing" past the timeout is reported as failed', async () => {
  await fake.tenderDocument.updateMany({ where: { tenderId: T.rate }, data: { status: 'processing' } });
  fake.tenderDocument.rows.find((d) => d.tenderId === T.rate)!.updatedAt = new Date(Date.now() - 20 * 60 * 1000);
  const r = await api('GET', `/tenders/${T.rate}/document`, 'owner4');
  assert.equal(r.json.data.status, 'failed');
  assert.match(r.json.data.errorMessage, /interrupted/i);
});

// ─── download ─────────────────────────────────────────────────────────────────

test('download returns the exact stored bytes as an attachment, never cached', async () => {
  const res = await fetch(`${base}/tenders/${T.main}/document/file`, { headers: { Authorization: `Bearer ${tokens.vendor1}` } });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'application/pdf');
  assert.match(res.headers.get('content-disposition') ?? '', /^attachment; filename="tender\.pdf"/);
  assert.equal(res.headers.get('cache-control'), 'private, no-store');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  const bytes = Buffer.from(await res.arrayBuffer());
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), crypto.createHash('sha256').update(fixture('sample-tender.pdf')).digest('hex'));
});

// ─── upload validation ────────────────────────────────────────────────────────

test('upload rejects non-PDFs, spoofed PDFs, scanned, encrypted, corrupt, oversized and mis-fielded files', async () => {
  const cases: { name: string; run: () => Promise<{ status: number; json: any }>; status: number; msg: RegExp }[] = [
    { name: 'wrong mime', run: () => upload(T.invalid, 'owner3', Buffer.from('hello'), { type: 'text/plain' }), status: 400, msg: /Only PDF/ },
    { name: 'wrong extension', run: () => upload(T.invalid, 'owner3', fixture('sample-tender.pdf'), { name: 'tender.exe' }), status: 400, msg: /Only PDF/ },
    { name: 'spoofed mime/extension, no %PDF- signature', run: () => upload(T.invalid, 'owner3', Buffer.from('<script>alert(1)</script>'), {}), status: 400, msg: /not a valid PDF/ },
    { name: 'signature but corrupt body', run: () => upload(T.invalid, 'owner3', Buffer.from('%PDF-1.4 garbage'), {}), status: 422, msg: /could not be read/ },
    { name: 'scanned/image-only', run: () => upload(T.invalid, 'owner3', fixture('image-only.pdf')), status: 422, msg: /scanned|image-only/i },
    { name: 'password protected', run: () => upload(T.invalid, 'owner3', fixture('encrypted.pdf')), status: 422, msg: /password/i },
    { name: 'wrong form field', run: () => upload(T.invalid, 'owner3', fixture('sample-tender.pdf'), { field: 'pdf' }), status: 400, msg: /Unexpected upload field/ },
    { name: 'over 10 MB', run: () => upload(T.invalid, 'owner3', Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(11 * 1024 * 1024)])), status: 413, msg: /too large/i },
  ];
  for (const c of cases) {
    const r = await c.run();
    assert.equal(r.status, c.status, `${c.name}: ${JSON.stringify(r.json)}`);
    assert.match(r.json.message, c.msg, c.name);
  }
  assert.equal(fake.tenderDocument.rows.filter((d) => d.tenderId === T.invalid).length, 0, 'rejected uploads leave no records');
  assert.equal(fake.tenderDocumentFile.rows.length, 1, 'only the one good document\'s file exists');
});

test('upload with no file at all -> 400', async () => {
  const res = await fetch(`${base}/tenders/${T.invalid}/document`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokens.owner3}`, 'Content-Type': 'application/json' },
    body: '{}',
  });
  assert.equal(res.status, 400);
});

test('non-ASCII file names survive upload and are sanitised in the download header', async () => {
  const r = await upload(T.invalid, 'owner3', fixture('sample-tender.pdf'), { name: 'निविदा/../tender "v2".pdf' });
  assert.equal(r.status, 202);
  assert.doesNotMatch(r.json.data.fileName, /[\\/"]/);
  const res = await fetch(`${base}/tenders/${T.invalid}/document/file`, { headers: { Authorization: `Bearer ${tokens.owner3}` } });
  assert.equal(res.status, 200);
  assert.doesNotMatch(res.headers.get('content-disposition')!, /[^\x20-\x7e]/, 'header value must be plain ASCII');
  await waitForStatus(T.invalid, 'owner3', 'ready');
});

// ─── replace / delete lifecycle ───────────────────────────────────────────────

test('re-uploading replaces the document: old chunks/file removed, new one answers', async () => {
  const oldDoc = fake.tenderDocument.rows.find((d) => d.tenderId === T.main)!;
  const r = await upload(T.main, 'owner', fixture('sample-tender.pdf'));
  assert.equal(r.status, 202);
  assert.notEqual(r.json.data.id, oldDoc.id);
  await waitForStatus(T.main, 'owner', 'ready');

  const mine = fake.tenderDocument.rows.filter((d) => d.tenderId === T.main);
  assert.equal(mine.length, 1);
  assert.ok(fake.tenderDocumentChunk.rows.filter((c) => c.tenderId === T.main).every((c) => c.documentId === mine[0].id));
  assert.equal(fake.tenderDocumentChunk.rows.filter((c) => c.documentId === oldDoc.id).length, 0);
  assert.equal(fake.tenderDocumentFile.rows.filter((f) => f.documentId === oldDoc.id).length, 0);
  assert.equal((await ask(T.main, 'vendor1', 'How much earnest money deposit must the bidder furnish?')).json.data.grounded, true);
});

test('delete by owner removes document, file and chunks; asking afterwards is 404', async () => {
  assert.equal((await api('DELETE', `/tenders/${T.main}/document`, 'owner')).status, 200);
  assert.equal(fake.tenderDocument.rows.filter((d) => d.tenderId === T.main).length, 0);
  assert.equal(fake.tenderDocumentChunk.rows.filter((c) => c.tenderId === T.main).length, 0);
  assert.equal((await api('GET', `/tenders/${T.main}/document`, 'owner')).json.data, null);
  assert.equal((await ask(T.main, 'vendor1', 'How much earnest money deposit?')).status, 404);
  assert.equal((await api('DELETE', `/tenders/${T.main}/document`, 'owner')).status, 404, 'deleting twice');
});

test('removeTenderDocument (used by tender deletion) cleans up everything for that tender', async () => {
  await removeTenderDocument(T.invalid);
  assert.equal(fake.tenderDocument.rows.filter((d) => d.tenderId === T.invalid).length, 0);
  assert.equal(fake.tenderDocumentChunk.rows.filter((c) => c.tenderId === T.invalid).length, 0);
  assert.equal(fake.tenderDocumentFile.rows.length, 0);
});

// ─── embedding client behaviour ───────────────────────────────────────────────

test('embeddings returned out of order are re-sorted by index (retrieval stays correct)', async () => {
  stub.shuffleEmbeddings = true;
  try {
    assert.equal((await upload(T.shuffle, 'owner2', fixture('sample-tender.pdf'))).status, 202);
    await waitForStatus(T.shuffle, 'owner2', 'ready');
    const r = await ask(T.shuffle, 'vendor1', 'How much earnest money deposit must the bidder furnish?');
    // (question embedding is a single item so shuffling it is a no-op; document chunk order is what matters)
    assert.equal(r.json.data.sources[0].pageStart, 3);
  } finally {
    stub.shuffleEmbeddings = false;
  }
});

// ─── provider failures never leak secrets ─────────────────────────────────────

test('embedding provider rejects credentials: document ends "failed" with a safe message (no key fragments)', async () => {
  stub.failEmbeddingsWith = 401;
  try {
    assert.equal((await upload(T.fail, 'owner2', fixture('sample-tender.pdf'))).status, 202);
    const doc = await waitForStatus(T.fail, 'owner2', 'failed');
    assert.doesNotMatch(JSON.stringify(doc), /sk-|secret-123456|Incorrect API key/i);
    assert.match(doc.errorMessage, /credentials/i);
    assert.equal(fake.tenderDocumentChunk.rows.filter((c) => c.tenderId === T.fail).length, 0, 'no partial chunks left behind');
    const a = await ask(T.fail, 'vendor1', 'How much earnest money deposit?');
    assert.equal(a.status, 409);
    assert.doesNotMatch(a.raw, /sk-|secret-123456/);
  } finally {
    stub.failEmbeddingsWith = null;
  }
});

test('chat provider failure -> 502 with a safe message', async () => {
  await upload(T.other, 'owner2', fixture('sample-tender.pdf'));
  await waitForStatus(T.other, 'owner2', 'ready');
  stub.failChatWith = 401;
  try {
    const r = await ask(T.other, 'vendor1', 'How much earnest money deposit must the bidder furnish?');
    assert.equal(r.status, 502);
    assert.doesNotMatch(r.raw, /sk-|secret-123456|Incorrect API key/i);
  } finally {
    stub.failChatWith = null;
  }
});

test('toSafeAiError maps provider statuses to safe user-facing messages', () => {
  const m = (status: number) => (toSafeAiError({ status, message: 'sk-leak-me' }, 'answering') as any);
  assert.equal(m(429).statusCode, 503);
  assert.equal(m(401).statusCode, 502);
  assert.equal(m(500).statusCode, 502);
  for (const s of [400, 401, 429, 500]) assert.doesNotMatch(m(s).message, /sk-leak-me/);
});

// ─── rate limiting ────────────────────────────────────────────────────────────

test('ask is rate limited per user (21st request in a minute -> 429) without affecting other users', async () => {
  await upload(T.main, 'owner', fixture('sample-tender.pdf'));
  await waitForStatus(T.main, 'owner', 'ready');
  const statuses: number[] = [];
  for (let i = 0; i < 21; i++) statuses.push((await ask(T.main, 'vendor3', 'Quantum entanglement xylophone')).status);
  assert.deepEqual(statuses.slice(0, 20).filter((s) => s !== 200), [], 'first 20 succeed');
  assert.equal(statuses[20], 429);
  assert.equal((await ask(T.main, 'vendor2', 'Quantum entanglement xylophone')).status, 200, 'other users unaffected');
});

test('document upload is rate limited per user (11th upload in an hour -> 429)', async () => {
  const statuses: number[] = [];
  for (let i = 0; i < 11; i++) statuses.push((await upload(T.rate, 'owner4', Buffer.from('x'), { type: 'text/plain' })).status);
  assert.equal(statuses[10], 429);
});

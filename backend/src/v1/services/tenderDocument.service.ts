import crypto from 'crypto';
import { Prisma, User } from '@prisma/client';
import prisma from '../../prisma';
import { AppError } from '../../utils/errors';
import { env } from '../config/env';
import { extractPdfPages } from '../rag/pdf';
import { chunkPages, Chunk } from '../rag/chunker';
import { assertAiConfigured, embedTexts, chatComplete } from '../rag/llm';
import {
  StoredChunk,
  rankChunks,
  toFloat32,
  getCachedChunks,
  setCachedChunks,
  evictCachedChunks,
} from '../rag/retrieval';
import {
  NOT_FOUND_ANSWER,
  SYSTEM_PROMPT,
  buildUserPrompt,
  parseModelAnswer,
  type ParsedAnswer,
} from '../rag/answer';

const OBJECT_ID_RE = /^[a-f\d]{24}$/i;

/** Statuses in which people other than the owner/admin may see the tender's document. */
const VIEWABLE_BY_OTHERS = ['open', 'closed', 'awarded'];
/** Statuses in which the owner may add or replace the document. */
const MANAGEABLE = ['draft', 'open'];

const MAX_CHUNKS = 1500;
const TOP_K = 8;
const INSERT_BATCH = 100;
/** A 'processing' document untouched for this long is assumed lost (e.g. server restart). */
const PROCESSING_STALE_MS = 15 * 60 * 1000;

// ─── Authorization ────────────────────────────────────────────────────────────

type Access = 'read' | 'manage';

/**
 * - manage (upload / replace / delete): only the company that owns the tender.
 * - read (view status, download, ask): the owner and admins always; everyone else only
 *   once the tender is public (open/closed/awarded). Drafts and cancelled tenders answer
 *   404 to outsiders so their existence is not revealed.
 */
export const authorizeTender = async (tenderId: string, user: User, access: Access) => {
  if (!OBJECT_ID_RE.test(tenderId)) throw new AppError('Tender not found.', 404);

  const tender = await prisma.tender.findUnique({
    where: { id: tenderId },
    select: { id: true, companyId: true, status: true },
  });
  if (!tender) throw new AppError('Tender not found.', 404);

  const isOwner = tender.companyId === user.id;
  const isAdmin = user.role === 'admin';

  if (access === 'manage') {
    if (!isOwner) {
      if (VIEWABLE_BY_OTHERS.includes(tender.status ?? '') || isAdmin) {
        throw new AppError('Only the company that owns this tender can manage its document.', 403);
      }
      throw new AppError('Tender not found.', 404);
    }
    return tender;
  }

  if (!isOwner && !isAdmin && !VIEWABLE_BY_OTHERS.includes(tender.status ?? '')) {
    throw new AppError('Tender not found.', 404);
  }
  return tender;
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

const PUBLIC_DOC_SELECT = {
  id: true,
  fileName: true,
  sizeBytes: true,
  pageCount: true,
  chunkCount: true,
  status: true,
  errorMessage: true,
  createdAt: true,
  updatedAt: true,
} as const;

const sanitizeFileName = (name: string): string => {
  const base = name
    .replace(/[\\/]+/g, '_')
    .replace(/[\u0000-\u001f\u007f"]/g, '')
    .trim()
    .slice(0, 150);
  return base || 'tender.pdf';
};

const removeDocumentRecords = async (documentId: string): Promise<void> => {
  await prisma.tenderDocumentChunk.deleteMany({ where: { documentId } });
  await prisma.tenderDocumentFile.deleteMany({ where: { documentId } });
  await prisma.tenderDocument.deleteMany({ where: { id: documentId } });
  evictCachedChunks(documentId);
};

/** Used by tender deletion so the PDF, its text and vectors never outlive the tender. */
export const removeTenderDocument = async (tenderId: string): Promise<void> => {
  const doc = await prisma.tenderDocument.findUnique({ where: { tenderId }, select: { id: true } });
  if (doc) await removeDocumentRecords(doc.id);
};

// ─── Status / metadata ────────────────────────────────────────────────────────

export const getDocument = async (tenderId: string, user: User) => {
  await authorizeTender(tenderId, user, 'read');

  const doc = await prisma.tenderDocument.findUnique({
    where: { tenderId },
    select: PUBLIC_DOC_SELECT,
  });
  if (!doc) return null;

  if (doc.status === 'processing' && Date.now() - doc.updatedAt.getTime() > PROCESSING_STALE_MS) {
    const message = 'Processing was interrupted. Please upload the document again.';
    await prisma.tenderDocument.updateMany({
      where: { id: doc.id, status: 'processing' },
      data: { status: 'failed', errorMessage: message },
    });
    return { ...doc, status: 'failed', errorMessage: message };
  }
  return doc;
};

// ─── Upload / processing ──────────────────────────────────────────────────────

/**
 * Embeds and stores the chunks of a document that was just created. Runs in the
 * background after the upload request has returned; it never throws.
 */
const embedAndStore = async (documentId: string, tenderId: string, chunks: Chunk[], model: string) => {
  const docExists = async () =>
    (await prisma.tenderDocument.count({ where: { id: documentId } })) > 0;

  try {
    const vectors = await embedTexts(
      chunks.map((c) => c.text),
      model,
    );
    const dim = vectors[0]?.length ?? 0;
    if (dim === 0 || vectors.some((v) => v.length !== dim)) {
      throw new AppError('The AI service returned inconsistent embeddings.', 502);
    }

    // The tender owner may have replaced/deleted the document while we were embedding.
    if (!(await docExists())) return;

    for (let i = 0; i < chunks.length; i += INSERT_BATCH) {
      await prisma.tenderDocumentChunk.createMany({
        data: chunks.slice(i, i + INSERT_BATCH).map((c, j) => ({
          documentId,
          tenderId,
          chunkIndex: c.index,
          pageStart: c.pageStart,
          pageEnd: c.pageEnd,
          text: c.text,
          embedding: vectors[i + j],
        })),
      });
    }

    if (!(await docExists())) {
      await prisma.tenderDocumentChunk.deleteMany({ where: { documentId } });
      return;
    }

    await prisma.tenderDocument.updateMany({
      where: { id: documentId },
      data: { status: 'ready', chunkCount: chunks.length, errorMessage: null },
    });
  } catch (err) {
    const message =
      err instanceof AppError ? err.message : 'Failed to store the processed document. Please upload it again.';
    console.error('[rag] document processing failed', { documentId, message });
    try {
      await prisma.tenderDocumentChunk.deleteMany({ where: { documentId } });
      await prisma.tenderDocument.updateMany({
        where: { id: documentId },
        data: { status: 'failed', errorMessage: message },
      });
    } catch (cleanupErr) {
      console.error('[rag] could not record processing failure', { documentId, name: (cleanupErr as Error)?.name });
    }
  }
};

export const uploadDocument = async (tenderId: string, user: User, file: Express.Multer.File | undefined) => {
  assertAiConfigured();
  const tender = await authorizeTender(tenderId, user, 'manage');

  if (!MANAGEABLE.includes(tender.status ?? '')) {
    throw new AppError('The document can only be changed while the tender is in draft or open.', 400);
  }
  if (!file || !file.buffer || file.buffer.length === 0) {
    throw new AppError('No file received. Send a PDF in the "file" field.', 400);
  }

  const buffer = file.buffer;
  // Signature check: the MIME type and extension come from the client and can be faked.
  if (!buffer.subarray(0, 1024).includes('%PDF-')) {
    throw new AppError('The uploaded file is not a valid PDF.', 400);
  }

  // Fail fast (before touching the DB) on unreadable / encrypted / scanned files.
  const extracted = await extractPdfPages(buffer);
  const chunks = chunkPages(extracted.pages);
  if (chunks.length === 0) {
    throw new AppError('No readable text was found in this PDF.', 422);
  }
  if (chunks.length > MAX_CHUNKS) {
    throw new AppError('This document is too large to index. Split it or upload a shorter version.', 422);
  }

  // One active document per tender: uploading replaces the previous one.
  await removeTenderDocument(tenderId);

  const model = env.OPENAI_EMBEDDING_MODEL;
  let doc;
  try {
    doc = await prisma.tenderDocument.create({
      data: {
        tenderId,
        uploadedById: user.id,
        fileName: sanitizeFileName(file.originalname),
        sizeBytes: buffer.length,
        sha256: crypto.createHash('sha256').update(buffer).digest('hex'),
        pageCount: extracted.pageCount,
        chunkCount: 0,
        status: 'processing',
        embeddingModel: model,
      },
      select: PUBLIC_DOC_SELECT,
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw new AppError('Another upload for this tender is already in progress. Try again in a moment.', 409);
    }
    throw err;
  }

  try {
    await prisma.tenderDocumentFile.create({ data: { documentId: doc.id, data: buffer } });
  } catch (err) {
    await removeDocumentRecords(doc.id);
    throw err;
  }

  // Embedding can take several seconds for long tenders: finish in the background and
  // let the client poll GET /tenders/:id/document for status.
  void embedAndStore(doc.id, tenderId, chunks, model);

  return doc;
};

export const deleteDocument = async (tenderId: string, user: User) => {
  await authorizeTender(tenderId, user, 'manage');
  const doc = await prisma.tenderDocument.findUnique({ where: { tenderId }, select: { id: true } });
  if (!doc) throw new AppError('This tender has no document.', 404);
  await removeDocumentRecords(doc.id);
};

export const getDocumentFile = async (tenderId: string, user: User) => {
  await authorizeTender(tenderId, user, 'read');
  const doc = await prisma.tenderDocument.findUnique({
    where: { tenderId },
    select: { id: true, fileName: true },
  });
  if (!doc) throw new AppError('This tender has no document.', 404);

  const file = await prisma.tenderDocumentFile.findUnique({ where: { documentId: doc.id } });
  if (!file) throw new AppError('The stored file is missing. Please upload the document again.', 404);
  return { fileName: doc.fileName, data: Buffer.from(file.data) };
};

// ─── Ask ──────────────────────────────────────────────────────────────────────

export const loadChunks = async (documentId: string): Promise<StoredChunk[]> => {
  const cached = getCachedChunks(documentId);
  if (cached) return cached;

  const rows = await prisma.tenderDocumentChunk.findMany({
    where: { documentId },
    orderBy: { chunkIndex: 'asc' },
    select: { id: true, chunkIndex: true, pageStart: true, pageEnd: true, text: true, embedding: true },
  });
  const chunks = rows.map((r) => ({ ...r, embedding: toFloat32(r.embedding) }));
  if (chunks.length > 0) setCachedChunks(documentId, chunks);
  return chunks;
};

export type AskResult = ParsedAnswer & { retrievedCount: number };

export const askTender = async (tenderId: string, user: User, question: string): Promise<AskResult> => {
  assertAiConfigured();
  await authorizeTender(tenderId, user, 'read');

  const doc = await prisma.tenderDocument.findUnique({
    where: { tenderId },
    select: { id: true, status: true, embeddingModel: true, errorMessage: true },
  });
  if (!doc) throw new AppError('No document has been uploaded for this tender yet.', 404);
  if (doc.status === 'processing') {
    throw new AppError('The document is still being processed. Try again in a moment.', 409);
  }
  if (doc.status !== 'ready') {
    throw new AppError(doc.errorMessage ?? 'The document could not be processed. Upload it again.', 409);
  }

  const chunks = await loadChunks(doc.id);
  if (chunks.length === 0) {
    throw new AppError('The document has no indexed content. Upload it again.', 409);
  }

  // Embed the question with the SAME model that indexed the document.
  const [queryVec] = await embedTexts([question], doc.embeddingModel);
  const queryEmbedding = toFloat32(queryVec);
  if (queryEmbedding.length !== chunks[0].embedding.length) {
    throw new AppError('The document was indexed with a different embedding model. Upload it again.', 409);
  }

  const ranked = rankChunks(queryEmbedding, question, chunks, {
    topK: TOP_K,
    minScore: env.RAG_MIN_SIMILARITY,
  });

  if (ranked.length === 0) {
    return {
      grounded: false,
      answer: NOT_FOUND_ANSWER,
      sources: [],
      reason: 'no_relevant_passages',
      retrievedCount: 0,
    };
  }

  const raw = await chatComplete(
    [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: buildUserPrompt(question, ranked) },
    ],
    env.OPENAI_CHAT_MODEL,
  );

  const parsed = parseModelAnswer(raw, ranked);
  console.log('[rag] answered', {
    documentId: doc.id,
    retrieved: ranked.length,
    grounded: parsed.grounded,
    ...(parsed.grounded ? { cited: parsed.sources.length } : { reason: parsed.reason }),
  });
  return { ...parsed, retrievedCount: ranked.length };
};

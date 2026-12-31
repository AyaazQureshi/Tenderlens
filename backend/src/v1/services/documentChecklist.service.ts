import { Prisma, User } from '@prisma/client';
import prisma from '../../prisma';
import { AppError } from '../../utils/errors';
import { env } from '../config/env';
import { assertAiConfigured, embedTexts, chatComplete } from '../rag/llm';
import { toFloat32 } from '../rag/retrieval';
import {
  CATEGORIES,
  RETRIEVAL_QUERIES,
  FULL_DOCUMENT_CHUNK_LIMIT,
  CHECKLIST_SYSTEM_PROMPT,
  buildChecklistPrompt,
  parseChecklistResponse,
  planMerge,
  selectPassages,
  computeStats,
  type ItemStatus,
} from '../rag/checklist';
import { authorizeTender, loadChunks } from './tenderDocument.service';
import { formatPageLabel } from '../rag/chunker';

const categoryOrder = new Map<string, number>(CATEGORIES.map((c, i) => [c.value, i]));

const toView = (i: any) => ({
  id: i.id as string,
  name: i.name as string,
  category: i.category as string,
  description: i.description as string,
  requirement: i.requirement as 'mandatory' | 'optional' | 'unclear',
  pageStart: (i.pageStart ?? null) as number | null,
  pageEnd: (i.pageEnd ?? null) as number | null,
  pageLabel: i.pageStart ? formatPageLabel(i.pageStart, i.pageEnd ?? i.pageStart) : null,
  clause: (i.clause ?? null) as string | null,
  evidence: (i.evidence ?? null) as string | null,
  status: i.status as ItemStatus,
  notes: (i.notes ?? '') as string,
  stale: Boolean(i.stale),
});

const findChecklist = async (userId: string, tenderId: string) => {
  const rows = await prisma.documentChecklist.findMany({ where: { userId, tenderId } });
  return rows[0] ?? null;
};

const findDocument = (tenderId: string) =>
  prisma.tenderDocument.findUnique({
    where: { tenderId },
    select: { id: true, status: true, sha256: true, fileName: true, pageCount: true, embeddingModel: true, errorMessage: true },
  });

/** Current checklist for this user and tender (database only — no LLM call). */
export const getChecklist = async (tenderId: string, user: User) => {
  const tender = await authorizeTender(tenderId, user, 'read');
  const doc = await findDocument(tender.id);
  const checklist = await findChecklist(user.id, tender.id);

  const document = doc
    ? { status: doc.status as string, fileName: doc.fileName, pageCount: doc.pageCount, errorMessage: doc.errorMessage ?? null }
    : null;

  if (!checklist) return { tenderId: tender.id, document, checklist: null };

  const rows = await prisma.documentChecklistItem.findMany({ where: { checklistId: checklist.id } });
  const items = rows
    .map(toView)
    .sort(
      (a, b) =>
        Number(a.stale) - Number(b.stale) ||
        (categoryOrder.get(a.category) ?? 99) - (categoryOrder.get(b.category) ?? 99) ||
        (a.pageStart ?? 1e9) - (b.pageStart ?? 1e9) ||
        a.name.localeCompare(b.name),
    );

  return {
    tenderId: tender.id,
    document,
    checklist: {
      id: checklist.id,
      generatedAt: checklist.generatedAt,
      sourceFileName: checklist.sourceFileName ?? null,
      notes: checklist.extractionNote ? checklist.extractionNote.split('\n') : [],
      // The PDF was replaced (or removed) after this checklist was generated.
      needsRegeneration: Boolean(doc && checklist.sourceSha256 && checklist.sourceSha256 !== doc.sha256),
      documentRemoved: !doc,
      items,
      stats: computeStats(items),
    },
  };
};

/**
 * Generate — or regenerate — the checklist from the tender's uploaded PDF.
 * Regeneration merges: existing items keep their status and notes, new requirements are
 * added, and items no longer found are flagged `stale` instead of being deleted.
 */
export const generateChecklist = async (tenderId: string, user: User) => {
  assertAiConfigured();
  const tender = await authorizeTender(tenderId, user, 'read');

  const doc = await findDocument(tender.id);
  if (!doc) throw new AppError('No PDF has been uploaded for this tender yet, so there is nothing to extract.', 404);
  if (doc.status === 'processing') throw new AppError('The tender PDF is still being processed. Try again in a moment.', 409);
  if (doc.status !== 'ready') throw new AppError(doc.errorMessage ?? 'The tender PDF could not be processed.', 409);

  const chunks = await loadChunks(doc.id);
  if (chunks.length === 0) throw new AppError('The tender PDF has no indexed text. Upload it again.', 409);

  // Only long documents need retrieval (and therefore embeddings of our queries).
  let queryVectors: Float32Array[] = [];
  if (chunks.length > FULL_DOCUMENT_CHUNK_LIMIT) {
    const vecs = await embedTexts(RETRIEVAL_QUERIES, doc.embeddingModel);
    queryVectors = vecs.map(toFloat32);
    if (queryVectors[0].length !== chunks[0].embedding.length) {
      throw new AppError('The document was indexed with a different embedding model. Upload it again.', 409);
    }
  }
  const { passages, mode } = selectPassages(chunks, queryVectors, env.RAG_MIN_SIMILARITY);

  const notes: string[] = [];
  let extracted: ReturnType<typeof parseChecklistResponse> = { items: [], dropped: 0 };

  if (passages.length === 0) {
    notes.push('No passages about required documents could be located in the PDF text.');
  } else {
    const raw = await chatComplete(
      [
        { role: 'system', content: CHECKLIST_SYSTEM_PROMPT },
        { role: 'user', content: buildChecklistPrompt(passages) },
      ],
      env.OPENAI_CHAT_MODEL,
      { maxTokens: 3500 },
    );
    try {
      extracted = parseChecklistResponse(raw, passages);
    } catch {
      throw new AppError('The AI service returned an unreadable response. Please try again.', 502);
    }
  }

  if (mode === 'retrieved') {
    notes.push('This is a long document: only the passages most likely to list required documents were analysed. The list may be incomplete — check the PDF.');
  }
  if (extracted.dropped > 0) {
    notes.push(`${extracted.dropped} suggested entr${extracted.dropped === 1 ? 'y was' : 'ies were'} discarded because the supporting text could not be verified in the PDF.`);
  }
  if (extracted.items.length === 0 && passages.length > 0) {
    notes.push('No explicitly required documents were found in the PDF text. The tender may describe them in scanned pages, images or separate annexures that could not be read.');
  }

  // The owner may have replaced the PDF while we were extracting: do not save results for a stale file.
  const doc2 = await findDocument(tender.id);
  if (!doc2 || doc2.id !== doc.id || doc2.sha256 !== doc.sha256) {
    throw new AppError('The tender PDF changed while the checklist was being generated. Please generate it again.', 409);
  }

  let checklist = await findChecklist(user.id, tender.id);
  if (!checklist) {
    try {
      checklist = await prisma.documentChecklist.create({ data: { userId: user.id, tenderId: tender.id } });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        checklist = await findChecklist(user.id, tender.id); // concurrent request created it
      } else {
        throw err;
      }
    }
    if (!checklist) throw new AppError('Could not create the checklist. Please try again.', 500);
  }

  const existing = await prisma.documentChecklistItem.findMany({
    where: { checklistId: checklist.id },
    select: { id: true, key: true, stale: true },
  });
  const plan = planMerge(existing as { id: string; key: string; stale: boolean }[], extracted.items);

  const fields = (i: (typeof extracted.items)[number]) => ({
    name: i.name,
    category: i.category,
    description: i.description,
    requirement: i.requirement,
    pageStart: i.pageStart,
    pageEnd: i.pageEnd,
    clause: i.clause,
    evidence: i.evidence,
    stale: false,
  });

  if (plan.create.length > 0) {
    await prisma.documentChecklistItem.createMany({
      data: plan.create.map((i) => ({ checklistId: checklist!.id, key: i.key, status: 'pending', notes: '', ...fields(i) })),
    });
  }
  // status and notes are deliberately NOT part of the update payload.
  for (const u of plan.update) {
    await prisma.documentChecklistItem.updateMany({ where: { id: u.id, checklistId: checklist.id }, data: fields(u.item) });
  }
  for (const id of plan.markStale) {
    await prisma.documentChecklistItem.updateMany({ where: { id, checklistId: checklist.id }, data: { stale: true } });
  }

  await prisma.documentChecklist.updateMany({
    where: { id: checklist.id },
    data: {
      sourceDocumentId: doc.id,
      sourceSha256: doc.sha256,
      sourceFileName: doc.fileName,
      generatedAt: new Date(),
      extractionNote: notes.length ? notes.join('\n') : null,
    },
  });

  console.log('[checklist] generated', {
    tenderId: tender.id,
    mode,
    passages: passages.length,
    found: extracted.items.length,
    created: plan.create.length,
    updated: plan.update.length,
    stale: plan.markStale.length,
    dropped: extracted.dropped,
  });

  return getChecklist(tender.id, user);
};

const loadOwnItem = async (tenderId: string, itemId: string, user: User) => {
  const tender = await authorizeTender(tenderId, user, 'read');
  const checklist = await findChecklist(user.id, tender.id);
  const item = checklist
    ? await prisma.documentChecklistItem.findUnique({ where: { id: itemId } })
    : null;
  // Items of other users' checklists answer 404, same as a missing item.
  if (!checklist || !item || item.checklistId !== checklist.id) throw new AppError('Checklist item not found.', 404);
  return { checklist, item };
};

export const updateChecklistItem = async (
  tenderId: string,
  itemId: string,
  user: User,
  patch: { status?: ItemStatus; notes?: string },
) => {
  const { checklist, item } = await loadOwnItem(tenderId, itemId, user);
  const data: { status?: string; notes?: string } = {};
  if (patch.status !== undefined) data.status = patch.status;
  if (patch.notes !== undefined) data.notes = patch.notes;
  if (Object.keys(data).length > 0) {
    await prisma.documentChecklistItem.updateMany({ where: { id: item.id, checklistId: checklist.id }, data });
  }
  const fresh = await prisma.documentChecklistItem.findUnique({ where: { id: item.id } });
  return toView(fresh);
};

/** Only items that are no longer in the current PDF may be removed, and only by the person who owns them. */
export const deleteStaleItem = async (tenderId: string, itemId: string, user: User) => {
  const { checklist, item } = await loadOwnItem(tenderId, itemId, user);
  if (!item.stale) {
    throw new AppError('Only items that are no longer found in the current PDF can be removed.', 400);
  }
  await prisma.documentChecklistItem.deleteMany({ where: { id: item.id, checklistId: checklist.id } });
};

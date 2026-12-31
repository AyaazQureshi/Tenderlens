import { Prisma, User } from '@prisma/client';
import prisma from '../../prisma';
import { AppError } from '../../utils/errors';
import { env } from '../config/env';
import { assertAiConfigured, embedTexts, chatComplete } from '../rag/llm';
import { toFloat32 } from '../rag/retrieval';
import { FULL_DOCUMENT_CHUNK_LIMIT } from '../rag/checklist';
import {
  ELIGIBILITY_QUERIES,
  ELIGIBILITY_SYSTEM_PROMPT,
  DOCUMENT_TYPES,
  buildEligibilityPrompt,
  evaluateAll,
  parseEligibilityResponse,
  selectEligibilityPassages,
  type Profile,
  type Requirement,
} from '../rag/eligibility';
import { ProfileDto } from '../dtos/eligibility.dto';
import { authorizeTender, loadChunks } from './tenderDocument.service';


const findDocument = (tenderId: string) =>
  prisma.tenderDocument.findUnique({
    where: { tenderId },
    select: { id: true, status: true, sha256: true, fileName: true, pageCount: true, sizeBytes: true, embeddingModel: true, errorMessage: true },
  });

const findAssessment = async (userId: string, tenderId: string) => {
  const rows = await prisma.eligibilityAssessment.findMany({ where: { userId, tenderId } });
  return rows[0] ?? null;
};

/** Stored JSON is re-validated on read so an old or hand-edited record can never crash the evaluator. */
const readProfile = (json: unknown): Profile | null => {
  const r = ProfileDto.safeParse(json);
  return r.success ? (r.data as Profile) : null;
};

const toRequirements = (json: unknown): Requirement[] => (Array.isArray(json) ? (json as Requirement[]) : []);

/** Everything the Eligibility Checker screen needs for one tender and the signed-in user. Database only — no LLM call. */
export const getEligibility = async (tenderId: string, user: User) => {
  const access = await authorizeTender(tenderId, user, 'read');

  const tender = await prisma.tender.findUnique({
    where: { id: access.id },
    select: {
      id: true, title: true, description: true, category: true, state: true, cost: true,
      deadline: true, status: true, companyName: true,
    },
  });
  if (!tender) throw new AppError('Tender not found.', 404);

  const doc = await findDocument(tender.id);
  const set = await prisma.eligibilityRequirementSet.findUnique({ where: { tenderId: tender.id } });
  const assessment = await findAssessment(user.id, tender.id);

  const requirements = set ? toRequirements(set.requirements) : [];
  const profile = assessment ? readProfile(assessment.profile) : null;
  const evaluation = set && profile ? evaluateAll(requirements, profile) : null;

  return {
    tender,
    document: doc
      ? { status: doc.status as string, fileName: doc.fileName, pageCount: doc.pageCount, sizeBytes: doc.sizeBytes, errorMessage: doc.errorMessage ?? null }
      : null,
    requirementSet: set
      ? {
          extractedAt: set.extractedAt,
          sourceFileName: set.sourceFileName ?? null,
          notes: set.note ? set.note.split('\n') : [],
          count: requirements.length,
          // The PDF was replaced (or removed) after the requirements were extracted.
          needsRefresh: Boolean(doc && doc.sha256 !== set.sourceSha256),
          documentRemoved: !doc,
        }
      : null,
    assessment: assessment
      ? {
          id: assessment.id,
          profile,
          savedScore: assessment.score ?? null,
          savedResult: assessment.result ?? null,
          evaluatedAt: assessment.evaluatedAt ?? null,
          updatedAt: assessment.updatedAt,
        }
      : null,
    evaluation,
    documentTypes: DOCUMENT_TYPES,
    defaults: { companyName: user.name ?? '' },
  };
};

/**
 * Extract the eligibility conditions from the tender's uploaded PDF (existing RAG index, one LLM call).
 * The result is shared by every vendor of this tender and is replaced when the PDF changes or on re-extraction.
 */
export const extractRequirements = async (tenderId: string, user: User) => {
  assertAiConfigured();
  const tender = await authorizeTender(tenderId, user, 'read');

  const doc = await findDocument(tender.id);
  if (!doc) throw new AppError('No PDF has been uploaded for this tender yet, so there is nothing to extract.', 404);
  if (doc.status === 'processing') throw new AppError('The tender PDF is still being processed. Try again in a moment.', 409);
  if (doc.status !== 'ready') throw new AppError(doc.errorMessage ?? 'The tender PDF could not be processed.', 409);

  const chunks = await loadChunks(doc.id);
  if (chunks.length === 0) throw new AppError('The tender PDF has no indexed text. Upload it again.', 409);

  let queryVectors: Float32Array[] = [];
  if (chunks.length > FULL_DOCUMENT_CHUNK_LIMIT) {
    const vecs = await embedTexts(ELIGIBILITY_QUERIES, doc.embeddingModel);
    queryVectors = vecs.map(toFloat32);
    if (queryVectors[0].length !== chunks[0].embedding.length) {
      throw new AppError('The document was indexed with a different embedding model. Upload it again.', 409);
    }
  }
  const { passages, mode } = selectEligibilityPassages(chunks, queryVectors, env.RAG_MIN_SIMILARITY);

  const notes: string[] = [];
  let parsed: ReturnType<typeof parseEligibilityResponse> = { requirements: [], dropped: 0, downgraded: 0 };

  if (passages.length === 0) {
    notes.push('No passages about eligibility conditions could be located in the PDF text.');
  } else {
    const raw = await chatComplete(
      [
        { role: 'system', content: ELIGIBILITY_SYSTEM_PROMPT },
        { role: 'user', content: buildEligibilityPrompt(passages) },
      ],
      env.OPENAI_CHAT_MODEL,
      { maxTokens: 3500 },
    );
    try {
      parsed = parseEligibilityResponse(raw, passages);
    } catch {
      throw new AppError('The AI service returned an unreadable response. Please try again.', 502);
    }
  }

  if (mode === 'retrieved') {
    notes.push('This is a long document: only the passages most likely to state eligibility conditions were analysed. The list may be incomplete — read the tender.');
  }
  if (parsed.dropped > 0) {
    notes.push(`${parsed.dropped} suggested condition${parsed.dropped === 1 ? ' was' : 's were'} discarded because the supporting text could not be verified in the PDF.`);
  }
  if (parsed.downgraded > 0) {
    notes.push(`${parsed.downgraded} condition${parsed.downgraded === 1 ? ' contains' : 's contain'} figures or names that could not be confirmed in the quoted text, so ${parsed.downgraded === 1 ? 'it is' : 'they are'} marked for manual verification.`);
  }
  if (parsed.requirements.length === 0 && passages.length > 0) {
    notes.push('No explicit eligibility conditions were found in the PDF text. They may be in scanned pages, images or separate annexures that could not be read.');
  }

  // Do not save results for a PDF that was replaced while we were extracting.
  const doc2 = await findDocument(tender.id);
  if (!doc2 || doc2.id !== doc.id || doc2.sha256 !== doc.sha256) {
    throw new AppError('The tender PDF changed while the requirements were being extracted. Please try again.', 409);
  }

  const data = {
    sourceDocumentId: doc.id,
    sourceSha256: doc.sha256,
    sourceFileName: doc.fileName,
    requirements: parsed.requirements as unknown as Prisma.InputJsonValue,
    note: notes.length ? notes.join('\n') : null,
    extractedAt: new Date(),
  };
  const existing = await prisma.eligibilityRequirementSet.findUnique({ where: { tenderId: tender.id } });
  if (existing) {
    await prisma.eligibilityRequirementSet.update({ where: { id: existing.id }, data });
  } else {
    try {
      await prisma.eligibilityRequirementSet.create({ data: { tenderId: tender.id, ...data } });
    } catch (err) {
      if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')) throw err;
      await prisma.eligibilityRequirementSet.update({ where: { tenderId: tender.id }, data }); // concurrent request created it
    }
  }

  console.log('[eligibility] extracted', {
    tenderId: tender.id, mode, passages: passages.length, found: parsed.requirements.length,
    dropped: parsed.dropped, downgraded: parsed.downgraded,
  });
  return getEligibility(tender.id, user);
};

/** Save (create or replace) the signed-in user's assessment for this tender and re-score it. */
export const saveAssessment = async (tenderId: string, user: User, profile: Profile) => {
  const tender = await authorizeTender(tenderId, user, 'read');
  const set = await prisma.eligibilityRequirementSet.findUnique({ where: { tenderId: tender.id } });

  const summary = set ? evaluateAll(toRequirements(set.requirements), profile).summary : null;
  const data = {
    profile: profile as unknown as Prisma.InputJsonValue,
    score: summary ? summary.score : null,
    result: summary ? summary.result : null,
    requirementsSha: set ? set.sourceSha256 : null,
    evaluatedAt: summary ? new Date() : null,
  };

  const existing = await findAssessment(user.id, tender.id);
  if (existing) {
    await prisma.eligibilityAssessment.updateMany({ where: { id: existing.id, userId: user.id }, data });
  } else {
    try {
      await prisma.eligibilityAssessment.create({ data: { userId: user.id, tenderId: tender.id, ...data } });
    } catch (err) {
      if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')) throw err;
      await prisma.eligibilityAssessment.updateMany({ where: { userId: user.id, tenderId: tender.id }, data });
    }
  }
  return getEligibility(tender.id, user);
};

export const deleteAssessment = async (tenderId: string, user: User) => {
  const tender = await authorizeTender(tenderId, user, 'read');
  const res = await prisma.eligibilityAssessment.deleteMany({ where: { userId: user.id, tenderId: tender.id } });
  if (res.count === 0) throw new AppError('Assessment not found.', 404);
};

/** The signed-in user's saved assessments, newest first. */
export const listAssessments = async (user: User) => {
  const rows = await prisma.eligibilityAssessment.findMany({
    where: { userId: user.id },
    orderBy: { updatedAt: 'desc' },
    take: 100,
    include: { tender: { select: { id: true, title: true, status: true, companyName: true, deadline: true } } },
  });
  return rows.map((r) => {
    const profile = readProfile(r.profile);
    return {
      id: r.id,
      tenderId: r.tenderId,
      tender: r.tender,
      companyName: profile?.companyName ?? null,
      score: r.score ?? null,
      result: r.result ?? null,
      evaluatedAt: r.evaluatedAt ?? null,
      updatedAt: r.updatedAt,
    };
  });
};


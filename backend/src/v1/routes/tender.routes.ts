import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import authMiddleware from '../middlewares/auth.middleware';
import * as tc from '../controllers/tender.controller';
import * as dc from '../controllers/tenderDocument.controller';
import * as cc from '../controllers/documentChecklist.controller';
import * as bc from '../controllers/bidCost.controller';
import * as ec from '../controllers/eligibility.controller';
import { validate } from '../middlewares/validate.middleware';
import { uploadSingle } from '../middlewares/upload.middleware';
import { uploadPdf } from '../middlewares/uploadPdf.middleware';
import {
  CreateTenderDto,
  UpdateTenderDto,
  ReviewTenderDto,
  CreateBidDto,
  QuestionDto,
  AnswerDto,
} from '../dtos/tender.dto';
import { AskTenderDto } from '../dtos/tenderDocument.dto';
import { UpdateChecklistItemDto } from '../dtos/documentChecklist.dto';
import { BidCostScenarioDto } from '../dtos/bidCost.dto';
import { SaveEligibilityDto } from '../dtos/eligibility.dto';

const router = Router();

// Per-user limits on the endpoints that cost money (LLM / embeddings). They run after
// authMiddleware, so the key is the authenticated user rather than the IP address.
const perUser = (windowMs: number, max: number, message: string) =>
  rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => req.user?.id ?? req.ip,
    message: { success: false, message },
  });
const askLimiter = perUser(60 * 1000, 20, 'Too many questions. Please wait a minute and try again.');
const checklistGenerateLimiter = perUser(60 * 1000, 5, 'Too many checklist requests. Please wait a minute and try again.');
const eligibilityExtractLimiter = perUser(60 * 1000, 5, 'Too many eligibility requests. Please wait a minute and try again.');
const documentUploadLimiter = perUser(60 * 60 * 1000, 10, 'Too many document uploads. Please try again later.');

// ─── Top-level bid routes (fixed paths BEFORE /:tenderId) ─────────────────────
router.delete('/bids/:bidId',          authMiddleware, tc.deleteBid);
router.patch('/bids/:bidId/withdraw',  authMiddleware, tc.withdrawBid);
router.put('/bids/:bidId/accept',      authMiddleware, tc.acceptBid);
router.put('/bids/:bidId/reject',      authMiddleware, tc.rejectBid);

// ─── Eligibility Checker (fixed path BEFORE /:tenderId) ───────────────────────
router.get('/eligibility/assessments', authMiddleware, ec.list);

// ─── Image upload ──────────────────────────────────────────────────────────────
router.post('/upload', authMiddleware, uploadSingle, tc.uploadImage);

// ─── Tender collection ─────────────────────────────────────────────────────────
// GET /tenders?page=&limit=&q=&category=&state=&authority=&minBudget=&maxBudget=&deadlineFrom=&deadlineTo=&sort=&status=
router.get('/',           authMiddleware, tc.getAllTenders);
router.post('/',          authMiddleware, validate(CreateTenderDto), tc.createTender);
// GET /tenders/search?name=&page=&limit=
router.get('/search',     authMiddleware, tc.searchTenders);
router.get('/mine',       authMiddleware, tc.getMyTenders);
router.get('/won',        authMiddleware, tc.getWonTenders);
router.get('/categories', authMiddleware, tc.getAllCategories);
// GET /tenders/filter-options?status=  — values for the search filters (before /:tenderId)
router.get('/filter-options', authMiddleware, tc.getTenderFilterOptions);

// ─── Tender item ───────────────────────────────────────────────────────────────
router.get('/:tenderId',         authMiddleware, tc.getTenderById);
router.put('/:tenderId',         authMiddleware, validate(UpdateTenderDto), tc.updateTender);
router.delete('/:tenderId',      authMiddleware, tc.deleteTender);
router.get('/:tenderId/stats',   authMiddleware, tc.getTenderStats);

// Lifecycle transitions
router.patch('/:tenderId/publish', authMiddleware, tc.publishTender);
router.patch('/:tenderId/close',   authMiddleware, tc.closeTender);
router.patch('/:tenderId/cancel',  authMiddleware, tc.cancelTender);

// Admin review
router.put('/:tenderId/review',  authMiddleware, validate(ReviewTenderDto), tc.reviewTender);

// ─── RAG: tender document + "Ask This Tender" ──────────────────────────────────
router.get('/:tenderId/document',        authMiddleware, dc.getDocument);
router.post('/:tenderId/document',       authMiddleware, documentUploadLimiter, uploadPdf, dc.uploadDocument);
router.delete('/:tenderId/document',     authMiddleware, dc.deleteDocument);
router.get('/:tenderId/document/file',   authMiddleware, dc.downloadDocument);
router.post('/:tenderId/ask',            authMiddleware, askLimiter, validate(AskTenderDto), dc.askTender);

// ─── Explore Tools: Document Checklist (per user + tender) ─────────────────────
router.get('/:tenderId/eligibility',                           authMiddleware, ec.get);
router.post('/:tenderId/eligibility/extract',                  authMiddleware, eligibilityExtractLimiter, ec.extract);
router.put('/:tenderId/eligibility',                           authMiddleware, validate(SaveEligibilityDto), ec.save);
router.delete('/:tenderId/eligibility',                        authMiddleware, ec.remove);
router.get('/:tenderId/document-checklist',                   authMiddleware, cc.getChecklist);
router.post('/:tenderId/document-checklist/generate',         authMiddleware, checklistGenerateLimiter, cc.generateChecklist);
router.patch('/:tenderId/document-checklist/items/:itemId',   authMiddleware, validate(UpdateChecklistItemDto), cc.updateItem);
router.delete('/:tenderId/document-checklist/items/:itemId',  authMiddleware, cc.deleteItem);

// ─── Explore Tools: Bid Cost Calculator scenarios (per user + tender) ──────────
router.get('/:tenderId/bid-cost-scenarios',                                authMiddleware, bc.listScenarios);
router.post('/:tenderId/bid-cost-scenarios',                               authMiddleware, validate(BidCostScenarioDto), bc.createScenario);
router.put('/:tenderId/bid-cost-scenarios/:scenarioId',                    authMiddleware, validate(BidCostScenarioDto), bc.updateScenario);
router.post('/:tenderId/bid-cost-scenarios/:scenarioId/duplicate',         authMiddleware, bc.duplicateScenario);
router.delete('/:tenderId/bid-cost-scenarios/:scenarioId',                 authMiddleware, bc.deleteScenario);

// ─── Bids scoped to a tender ───────────────────────────────────────────────────
router.get('/:tenderId/bids',             authMiddleware, tc.getBidsForTender);
router.post('/:tenderId/bids',            authMiddleware, validate(CreateBidDto), tc.createBid);
router.get('/:tenderId/bids/:bidId',      authMiddleware, tc.getBidById);

// ─── Q&A scoped to a tender ────────────────────────────────────────────────────
router.get('/:tenderId/questions',                              authMiddleware, tc.getQuestions);
router.post('/:tenderId/questions',                             authMiddleware, validate(QuestionDto), tc.askQuestion);
router.post('/:tenderId/questions/:questionId/answers',         authMiddleware, validate(AnswerDto), tc.answerQuestion);

export default router;
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import authMiddleware from '../middlewares/auth.middleware';
import * as ic from '../controllers/insights.controller';

const router = Router();

// The AI endpoint costs money (LLM + embeddings): limit per authenticated user.
const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 6,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.id ?? req.ip,
  message: { success: false, message: 'Too many AI insight requests. Please wait a minute and try again.' },
});

// GET /insights      — deadlines, risk analysis and recommendations (database only, no LLM)
// GET /insights/ai   — AI summaries + eligibility / required documents (LLM + RAG)
router.get('/', authMiddleware, ic.getInsights);
router.get('/ai', authMiddleware, aiLimiter, ic.getAiInsights);

export default router;

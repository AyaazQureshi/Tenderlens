import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import authMiddleware from '../middlewares/auth.middleware';
import * as ac from '../controllers/analytics.controller';

const router = Router();

const perUser = (windowMs: number, max: number, message: string) =>
  rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => req.user?.id ?? req.ip,
    message: { success: false, message },
  });

// The dashboard fires one aggregation request per filter change; the AI summary costs money.
const analyticsLimiter = perUser(60 * 1000, 60, 'Too many analytics requests. Please wait a moment and try again.');
const aiLimiter = perUser(60 * 1000, 6, 'Too many AI summary requests. Please wait a minute and try again.');

// GET /analytics/tenders?dateFrom=&dateTo=&status=&category=&state=&authority=
//   — KPIs, chart series and tables for the filtered set (database aggregation only, no LLM)
router.get('/tenders', authMiddleware, analyticsLimiter, ac.getTenderAnalytics);
// GET /analytics/tenders/filters — values for the filter dropdowns
router.get('/tenders/filters', authMiddleware, analyticsLimiter, ac.getAnalyticsFilterOptions);
// GET /analytics/tenders/ai-summary?<same filters>&refresh=1 — optional AI narrative over the same aggregates
router.get('/tenders/ai-summary', authMiddleware, aiLimiter, ac.getAnalyticsAiSummary);

export default router;

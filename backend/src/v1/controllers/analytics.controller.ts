import { Request, Response, NextFunction } from 'express';
import { AppError } from '../../utils/errors';
import { TenderAnalyticsQueryDto } from '../dtos/analytics.dto';
import * as analyticsService from '../services/analytics.service';

/** Validates the query string and applies the caller's visibility rules. */
const parseFilters = (req: Request) => {
  const parsed = TenderAnalyticsQueryDto.safeParse(req.query);
  if (!parsed.success) {
    throw new AppError(parsed.error.issues[0]?.message ?? 'Invalid query parameters.', 400);
  }
  return { query: parsed.data, filters: analyticsService.toFilters(parsed.data, req.user) };
};

export const getTenderAnalytics = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { filters } = parseFilters(req);
    const data = await analyticsService.getTenderAnalytics(filters);
    res.status(200).json({ success: true, message: 'Analytics retrieved.', data });
  } catch (err) {
    next(err);
  }
};

export const getAnalyticsFilterOptions = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await analyticsService.getAnalyticsFilterOptions(req.user);
    res.status(200).json({ success: true, message: 'Analytics filter options retrieved.', data });
  } catch (err) {
    next(err);
  }
};

export const getAnalyticsAiSummary = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { query, filters } = parseFilters(req);
    const data = await analyticsService.getAnalyticsAiSummary(req.user, filters, query.refresh);
    res.status(200).json({ success: true, message: 'Analytics summary generated.', data });
  } catch (err) {
    next(err);
  }
};

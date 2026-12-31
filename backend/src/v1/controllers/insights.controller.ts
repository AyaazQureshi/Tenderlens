import { Request, Response, NextFunction } from 'express';
import * as insightsService from '../services/insights.service';

export const getInsights = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await insightsService.getInsights(req.user);
    res.status(200).json({ success: true, message: 'Insights retrieved.', data });
  } catch (err) {
    next(err);
  }
};

export const getAiInsights = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const refresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const data = await insightsService.getAiInsights(req.user, refresh);
    res.status(200).json({ success: true, message: 'AI insights generated.', data });
  } catch (err) {
    next(err);
  }
};

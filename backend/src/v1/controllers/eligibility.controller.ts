import { Request, Response, NextFunction } from 'express';
import * as service from '../services/eligibility.service';
import type { Profile } from '../rag/eligibility';

const wrap =
  (fn: (req: Request, res: Response) => Promise<void>) => async (req: Request, res: Response, next: NextFunction) => {
    try {
      await fn(req, res);
    } catch (err) {
      next(err);
    }
  };

export const get = wrap(async (req, res) => {
  const data = await service.getEligibility(req.params.tenderId, req.user);
  res.status(200).json({ success: true, message: 'Eligibility retrieved.', data });
});

export const extract = wrap(async (req, res) => {
  const data = await service.extractRequirements(req.params.tenderId, req.user);
  res.status(200).json({ success: true, message: 'Eligibility requirements extracted.', data });
});

export const save = wrap(async (req, res) => {
  const data = await service.saveAssessment(req.params.tenderId, req.user, req.body.profile as Profile);
  res.status(200).json({ success: true, message: 'Assessment saved.', data });
});

export const remove = wrap(async (req, res) => {
  await service.deleteAssessment(req.params.tenderId, req.user);
  res.status(200).json({ success: true, message: 'Assessment deleted.' });
});

export const list = wrap(async (req, res) => {
  const data = await service.listAssessments(req.user);
  res.status(200).json({ success: true, message: 'Assessments retrieved.', data });
});

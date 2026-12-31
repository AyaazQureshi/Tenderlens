import { Request, Response, NextFunction } from 'express';
import * as service from '../services/bidCost.service';

export const listScenarios = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await service.listScenarios(req.params.tenderId, req.user);
    res.status(200).json({ success: true, message: 'Scenarios retrieved.', data });
  } catch (err) {
    next(err);
  }
};

export const createScenario = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await service.createScenario(req.params.tenderId, req.user, req.body);
    res.status(201).json({ success: true, message: 'Scenario saved.', data });
  } catch (err) {
    next(err);
  }
};

export const updateScenario = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await service.updateScenario(req.params.tenderId, req.params.scenarioId, req.user, req.body);
    res.status(200).json({ success: true, message: 'Scenario updated.', data });
  } catch (err) {
    next(err);
  }
};

export const duplicateScenario = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await service.duplicateScenario(req.params.tenderId, req.params.scenarioId, req.user);
    res.status(201).json({ success: true, message: 'Scenario duplicated.', data });
  } catch (err) {
    next(err);
  }
};

export const deleteScenario = async (req: Request, res: Response, next: NextFunction) => {
  try {
    await service.deleteScenario(req.params.tenderId, req.params.scenarioId, req.user);
    res.status(200).json({ success: true, message: 'Scenario deleted.' });
  } catch (err) {
    next(err);
  }
};

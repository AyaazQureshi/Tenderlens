import { Request, Response, NextFunction } from 'express';
import * as service from '../services/documentChecklist.service';

const OBJECT_ID_RE = /^[a-f\d]{24}$/i;

export const getChecklist = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await service.getChecklist(req.params.tenderId, req.user);
    res.status(200).json({ success: true, message: 'Checklist retrieved.', data });
  } catch (err) {
    next(err);
  }
};

export const generateChecklist = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await service.generateChecklist(req.params.tenderId, req.user);
    res.status(200).json({ success: true, message: 'Checklist generated.', data });
  } catch (err) {
    next(err);
  }
};

export const updateItem = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!OBJECT_ID_RE.test(req.params.itemId)) {
      return res.status(404).json({ success: false, message: 'Checklist item not found.' });
    }
    const data = await service.updateChecklistItem(req.params.tenderId, req.params.itemId, req.user, req.body);
    return res.status(200).json({ success: true, message: 'Checklist item updated.', data });
  } catch (err) {
    return next(err);
  }
};

export const deleteItem = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!OBJECT_ID_RE.test(req.params.itemId)) {
      return res.status(404).json({ success: false, message: 'Checklist item not found.' });
    }
    await service.deleteStaleItem(req.params.tenderId, req.params.itemId, req.user);
    return res.status(200).json({ success: true, message: 'Checklist item removed.' });
  } catch (err) {
    return next(err);
  }
};

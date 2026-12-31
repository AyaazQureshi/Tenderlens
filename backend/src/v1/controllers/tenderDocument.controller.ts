import { Request, Response, NextFunction } from 'express';
import * as docService from '../services/tenderDocument.service';

export const getDocument = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await docService.getDocument(req.params.tenderId, req.user);
    res.status(200).json({ success: true, message: 'Document status retrieved.', data });
  } catch (err) {
    next(err);
  }
};

export const uploadDocument = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await docService.uploadDocument(req.params.tenderId, req.user, req.file);
    // 202: the file is accepted and stored; embedding continues in the background.
    res.status(202).json({ success: true, message: 'Document uploaded. Processing started.', data });
  } catch (err) {
    next(err);
  }
};

export const deleteDocument = async (req: Request, res: Response, next: NextFunction) => {
  try {
    await docService.deleteDocument(req.params.tenderId, req.user);
    res.status(200).json({ success: true, message: 'Document deleted.' });
  } catch (err) {
    next(err);
  }
};

export const downloadDocument = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { fileName, data } = await docService.getDocumentFile(req.params.tenderId, req.user);
    const asciiName = fileName.replace(/[^\x20-\x7e]/g, '_');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
    );
    res.setHeader('Content-Length', String(data.length));
    res.setHeader('Cache-Control', 'private, no-store');
    res.status(200).end(data);
  } catch (err) {
    next(err);
  }
};

export const askTender = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await docService.askTender(req.params.tenderId, req.user, req.body.question);
    res.status(200).json({ success: true, message: 'Answer generated.', data });
  } catch (err) {
    next(err);
  }
};

import { Request, Response, NextFunction } from 'express';
import * as service from '../services/purchaseOrder.service';

const wrap =
  (fn: (req: Request, res: Response) => Promise<void>) => async (req: Request, res: Response, next: NextFunction) => {
    try {
      await fn(req, res);
    } catch (err) {
      next(err);
    }
  };

const ok = (res: Response, data: unknown, message: string, status = 200) =>
  res.status(status).json({ success: true, message, data });

export const list = wrap(async (req, res) => {
  ok(res, await service.listPurchaseOrders(req.user, req.query as any), 'Purchase orders retrieved.');
});
export const eligibleTenders = wrap(async (req, res) => {
  ok(res, await service.listEligibleTenders(req.user), 'Eligible tenders retrieved.');
});
export const getOne = wrap(async (req, res) => {
  ok(res, await service.getPurchaseOrder(req.params.id, req.user), 'Purchase order retrieved.');
});
export const create = wrap(async (req, res) => {
  ok(res, await service.createPurchaseOrder(req.user, req.body), 'Purchase order created.', 201);
});
export const update = wrap(async (req, res) => {
  ok(res, await service.updatePurchaseOrder(req.params.id, req.user, req.body), 'Purchase order updated.');
});
export const remove = wrap(async (req, res) => {
  await service.deletePurchaseOrder(req.params.id, req.user);
  res.status(200).json({ success: true, message: 'Purchase order deleted.' });
});
export const changeStatus = wrap(async (req, res) => {
  ok(res, await service.changePurchaseOrderStatus(req.params.id, req.user, req.body.status), 'Status updated.');
});
export const addDelivery = wrap(async (req, res) => {
  ok(res, await service.addDelivery(req.params.id, req.user, req.body), 'Delivery recorded.', 201);
});
export const pdf = wrap(async (req, res) => {
  const { fileName, buffer } = await service.renderPurchaseOrderPdf(req.params.id, req.user);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
  res.setHeader('Content-Length', buffer.length);
  res.setHeader('Cache-Control', 'private, no-store');
  res.status(200).end(buffer);
});

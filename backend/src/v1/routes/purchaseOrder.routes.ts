import { Router } from 'express';
import authMiddleware from '../middlewares/auth.middleware';
import { validate } from '../middlewares/validate.middleware';
import * as pc from '../controllers/purchaseOrder.controller';
import { CreatePurchaseOrderDto, UpdatePurchaseOrderDto, PurchaseOrderStatusDto, AddDeliveryDto } from '../dtos/purchaseOrder.dto';

const router = Router();

// GET /purchase-orders?q=&status=&orderType=&tenderId=&sort=&page=&limit=
router.get('/', authMiddleware, pc.list);
router.post('/', authMiddleware, validate(CreatePurchaseOrderDto), pc.create);
// Fixed paths BEFORE /:id
router.get('/eligible-tenders', authMiddleware, pc.eligibleTenders);

router.get('/:id', authMiddleware, pc.getOne);
router.put('/:id', authMiddleware, validate(UpdatePurchaseOrderDto), pc.update);
router.delete('/:id', authMiddleware, pc.remove);
router.patch('/:id/status', authMiddleware, validate(PurchaseOrderStatusDto), pc.changeStatus);
router.post('/:id/deliveries', authMiddleware, validate(AddDeliveryDto), pc.addDelivery);
router.get('/:id/pdf', authMiddleware, pc.pdf);

export default router;

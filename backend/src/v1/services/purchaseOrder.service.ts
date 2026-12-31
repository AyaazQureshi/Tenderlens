import { User } from '@prisma/client';
import prisma from '../../prisma';
import { AppError } from '../../utils/errors';
import { notify } from '../../utils/notify';
import type { CreatePurchaseOrderInput, UpdatePurchaseOrderInput, AddDeliveryInput } from '../dtos/purchaseOrder.dto';
import {
  ORDER_TYPES,
  PO_STATUSES,
  PoActor,
  PoStatus,
  allowedNextStatuses,
  canTransition,
  cleanSearch,
  checkDeliveryLines,
  summarizeDeliveries,
  round3,
  statusAfterDelivery,
  computeTotals,
  formatPoNumber,
} from './purchaseOrder.utils';
import { buildPurchaseOrderPdf } from './purchaseOrder.pdf';

const OBJECT_ID_RE = /^[a-f\d]{24}$/i;
const PARTY = { select: { id: true, name: true, email: true } } as const;
const INCLUDE = {
  tender: { select: { id: true, title: true, category: true, status: true } },
  company: PARTY,
  vendor: PARTY,
  deliveries: { orderBy: { deliveredAt: 'desc' } },
} as const;

/** Statuses in which goods/work can be recorded as delivered. */
const DELIVERABLE: PoStatus[] = ['accepted', 'in_progress', 'partially_delivered'];

const isAdmin = (u: User) => u.role === 'admin';

/** Who is this user on this PO? Admins act as the buyer. null = no access. */
const actorOf = (po: { companyId: string; vendorId: string }, u: User): PoActor | null => {
  if (isAdmin(u) || po.companyId === u.id) return 'company';
  if (po.vendorId === u.id) return 'vendor';
  return null;
};

const toView = (po: any, user: User) => {
  const actor = actorOf(po, user);
  const sum = summarizeDeliveries(po.items ?? [], po.deliveries);
  // Completed only once everything is delivered; "partially delivered" only while some, but not all, has arrived.
  const allowed = (actor ? allowedNextStatuses(po.status as PoStatus, actor) : []).filter(
    (s) =>
      (s !== 'completed' || sum.fullyDelivered) &&
      (s !== 'partially_delivered' || (sum.anyDelivered && !sum.fullyDelivered)),
  );
  return {
    ...po,
    items: (po.items ?? []).map((it: any, i: number) => ({ ...it, ...sum.rows[i] })),
    deliveries: [...(po.deliveries ?? [])].sort(
      (a: any, b: any) => new Date(b.deliveredAt).getTime() - new Date(a.deliveredAt).getTime(),
    ),
    expectedDeliveryDate: po.deliveryDate ?? null,
    actualDeliveryDate: sum.actualDeliveryDate,
    deliveryProgress: sum.progress,
    fullyDelivered: sum.fullyDelivered,
    deliveryCount: sum.deliveryCount,
    canAddDelivery: !!actor && DELIVERABLE.includes(po.status as PoStatus) && !sum.fullyDelivered,
    myRole: actor,
    allowedStatuses: allowed,
    canEdit: actor === 'company' && po.status === 'draft',
    canDelete: actor === 'company' && po.status === 'draft',
  };
};

const loadForUser = async (id: string, user: User) => {
  if (!OBJECT_ID_RE.test(id)) throw new AppError('Purchase order not found.', 404);
  const po = await prisma.purchaseOrder.findUnique({ where: { id }, include: INCLUDE });
  if (!po) throw new AppError('Purchase order not found.', 404);
  const actor = actorOf(po, user);
  // Outsiders — and vendors looking at a draft — get a plain 404 so existence is not revealed.
  if (!actor || (actor === 'vendor' && po.status === 'draft')) throw new AppError('Purchase order not found.', 404);
  return { po, actor };
};

const assertCompany = (user: User) => {
  if (user.role !== 'company' && !isAdmin(user)) throw new AppError('Only companies can manage purchase orders.', 403);
};

/** The awarded tender, its owner check and the winning vendor. */
const loadAwardedTender = async (tenderId: string, user: User) => {
  if (!OBJECT_ID_RE.test(tenderId)) throw new AppError('Tender not found.', 404);
  const tender = await prisma.tender.findUnique({ where: { id: tenderId } });
  if (!tender || (tender.companyId !== user.id && !isAdmin(user))) throw new AppError('Tender not found.', 404);
  if (tender.status !== 'awarded' || !tender.buyerId)
    throw new AppError('Purchase orders can only be raised for awarded tenders.', 400);
  return { tender, vendorId: tender.buyerId };
};

// ─── Numbering ────────────────────────────────────────────────────────────────

const nextPoNumber = async (): Promise<string> => {
  const year = new Date().getFullYear();
  const id = `po-${year}`;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const row = await prisma.purchaseOrderCounter.upsert({
        where: { id },
        create: { id, seq: 1 },
        update: { seq: { increment: 1 } },
      });
      return formatPoNumber(year, row.seq);
    } catch (e: any) {
      if (e?.code !== 'P2002') throw e; // two first-of-the-year requests raced; retry
    }
  }
  throw new AppError('Could not generate a PO number. Please try again.', 503);
};

// ─── Queries ──────────────────────────────────────────────────────────────────

export interface ListParams {
  q?: string;
  status?: string;
  orderType?: string;
  tenderId?: string;
  sort?: string;
  page?: unknown;
  limit?: unknown;
}

export const listPurchaseOrders = async (user: User, params: ListParams) => {
  const page = Math.max(1, parseInt(String(params.page ?? '1'), 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(String(params.limit ?? '10'), 10) || 10));
  const q = cleanSearch(params.q);

  const and: any[] = [];
  if (isAdmin(user)) { /* sees everything */ }
  else if (user.role === 'company') and.push({ companyId: user.id });
  else and.push({ vendorId: user.id, status: { not: 'draft' } });

  if (params.status && (PO_STATUSES as readonly string[]).includes(params.status)) and.push({ status: params.status });
  if (params.orderType && (ORDER_TYPES as readonly string[]).includes(params.orderType)) and.push({ orderType: params.orderType });
  if (params.tenderId && OBJECT_ID_RE.test(params.tenderId)) and.push({ tenderId: params.tenderId });
  if (q) {
    const c = { contains: q, mode: 'insensitive' as const };
    and.push({
      OR: [{ poNumber: c }, { title: c }, { tender: { is: { title: c } } }, { vendor: { is: { name: c } } }, { company: { is: { name: c } } }],
    });
  }
  const where = and.length ? { AND: and } : {};

  const orderBy: any =
    params.sort === 'oldest' ? { createdAt: 'asc' }
    : params.sort === 'total_desc' ? { total: 'desc' }
    : params.sort === 'total_asc' ? { total: 'asc' }
    : { createdAt: 'desc' };

  const [total, rows] = await Promise.all([
    prisma.purchaseOrder.count({ where }),
    prisma.purchaseOrder.findMany({ where, include: INCLUDE, orderBy, skip: (page - 1) * limit, take: limit }),
  ]);
  return {
    purchaseOrders: rows.map((r) => toView(r, user)),
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
};

export const getPurchaseOrder = async (id: string, user: User) => {
  const { po } = await loadForUser(id, user);
  return toView(po, user);
};

/** Awarded tenders the user may raise a PO for, with their winning vendor. */
export const listEligibleTenders = async (user: User) => {
  assertCompany(user);
  const tenders = await prisma.tender.findMany({
    where: { status: 'awarded', buyerId: { not: null }, ...(isAdmin(user) ? {} : { companyId: user.id }) },
    include: { buyer: PARTY },
    orderBy: { updatedAt: 'desc' },
    take: 200,
  });
  return tenders.map((t) => ({
    id: t.id,
    title: t.title,
    category: t.category,
    cost: t.cost,
    vendor: t.buyer,
  }));
};

// ─── Commands ─────────────────────────────────────────────────────────────────

export const createPurchaseOrder = async (user: User, input: CreatePurchaseOrderInput) => {
  assertCompany(user);
  const { tender, vendorId } = await loadAwardedTender(input.tenderId, user);
  const totals = computeTotals(input.items);

  for (let attempt = 0; attempt < 3; attempt++) {
    const poNumber = await nextPoNumber();
    try {
      const po = await prisma.purchaseOrder.create({
        data: {
          poNumber,
          orderType: input.orderType,
          title: input.title ?? null,
          status: 'draft',
          tenderId: tender.id,
          companyId: tender.companyId,
          vendorId,
          items: totals.items,
          subtotal: totals.subtotal,
          gstTotal: totals.gstTotal,
          total: totals.total,
          issueDate: input.issueDate ?? null,
          deliveryDate: input.deliveryDate ?? null,
          paymentTerms: input.paymentTerms ?? null,
          notes: input.notes ?? null,
        },
        include: INCLUDE,
      });
      return toView(po, user);
    } catch (e: any) {
      if (e?.code !== 'P2002') throw e;
    }
  }
  throw new AppError('Could not create the purchase order. Please try again.', 503);
};

export const updatePurchaseOrder = async (id: string, user: User, input: UpdatePurchaseOrderInput) => {
  assertCompany(user);
  const { po, actor } = await loadForUser(id, user);
  if (actor !== 'company') throw new AppError('You do not have permission to edit this purchase order.', 403);
  if (po.status !== 'draft') throw new AppError('Only draft purchase orders can be edited.', 400);

  const totals = computeTotals(input.items);
  const updated = await prisma.purchaseOrder.update({
    where: { id: po.id },
    data: {
      orderType: input.orderType,
      title: input.title ?? null,
      items: totals.items,
      subtotal: totals.subtotal,
      gstTotal: totals.gstTotal,
      total: totals.total,
      issueDate: input.issueDate ?? null,
      deliveryDate: input.deliveryDate ?? null,
      paymentTerms: input.paymentTerms ?? null,
      notes: input.notes ?? null,
    },
    include: INCLUDE,
  });
  return toView(updated, user);
};

export const deletePurchaseOrder = async (id: string, user: User) => {
  assertCompany(user);
  const { po, actor } = await loadForUser(id, user);
  if (actor !== 'company') throw new AppError('You do not have permission to delete this purchase order.', 403);
  if (po.status !== 'draft') throw new AppError('Only draft purchase orders can be deleted. Cancel it instead.', 400);
  await prisma.purchaseOrder.delete({ where: { id: po.id } });
};

const STATUS_MESSAGES: Record<string, string> = {
  issued: 'has been issued to you',
  accepted: 'was accepted by the vendor',
  in_progress: 'is now in progress',
  partially_delivered: 'has been partially delivered',
  completed: 'is completed',
  cancelled: 'was cancelled',
};

export const changePurchaseOrderStatus = async (id: string, user: User, next: PoStatus) => {
  const { po, actor } = await loadForUser(id, user);
  const from = po.status as PoStatus;
  if (!canTransition(from, next, actor)) {
    throw new AppError(
      `You cannot move a purchase order from "${from}" to "${next}".`,
      actor === 'vendor' && canTransition(from, next, 'company') ? 403 : 400,
    );
  }
  if (next === 'issued' && (!po.items || po.items.length === 0)) throw new AppError('Add at least one item before issuing.', 400);
  if (next === 'completed' || next === 'partially_delivered') {
    const sum = summarizeDeliveries(po.items, po.deliveries as any);
    if (next === 'completed' && !sum.fullyDelivered)
      throw new AppError('A purchase order can be completed only after all ordered items are fully delivered.', 400);
    if (next === 'partially_delivered' && (!sum.anyDelivered || sum.fullyDelivered))
      throw new AppError('Record a partial delivery first; it moves the order to "partially delivered" automatically.', 400);
  }

  const data: Record<string, unknown> = { status: next };
  if (next === 'issued' && !po.issueDate) data.issueDate = new Date();

  // Compare-and-set on the old status so two concurrent transitions cannot both win.
  const res = await prisma.purchaseOrder.updateMany({ where: { id: po.id, status: from }, data });
  if (res.count === 0) throw new AppError('The purchase order was changed by someone else. Please refresh.', 409);

  const text = STATUS_MESSAGES[next];
  const target = actor === 'company' ? po.vendorId : po.companyId;
  // A cancelled draft was never visible to the vendor, so there is nobody to tell.
  if (text && !(next === 'cancelled' && from === 'draft')) {
    notify(target, `Purchase order ${po.poNumber} ${text}.`, `po_${next}`);
  }
  return getPurchaseOrder(po.id, user);
};

export const addDelivery = async (id: string, user: User, input: AddDeliveryInput) => {
  const { po } = await loadForUser(id, user);
  if (!DELIVERABLE.includes(po.status as PoStatus))
    throw new AppError('Deliveries can only be recorded on accepted or in-progress orders.', 400);

  const before = summarizeDeliveries(po.items, po.deliveries as any);
  if (before.fullyDelivered) throw new AppError('All ordered items have already been delivered.', 400);

  const problem = checkDeliveryLines(po.items, po.deliveries as any, input.lines);
  if (problem) throw new AppError(problem, 400);

  const lines = input.lines.map((l) => ({ itemIndex: l.itemIndex, quantity: round3(l.quantity) }));
  const after = summarizeDeliveries(po.items, [
    ...(po.deliveries as any[]),
    { id: 'new', deliveredAt: input.deliveredAt, lines },
  ]);
  const nextStatus = statusAfterDelivery(po.status as PoStatus, after.fullyDelivered);

  // One transaction: the guarded update on the PO (compare-and-set on updatedAt, which Prisma bumps on every
  // write) works as a lock, so two simultaneous deliveries cannot together exceed the ordered quantity;
  // the delivery row is only created if that guard passed.
  await prisma.$transaction(async (tx) => {
    const res = await tx.purchaseOrder.updateMany({
      where: { id: po.id, updatedAt: po.updatedAt },
      data: { status: nextStatus },
    });
    if (res.count === 0)
      throw new AppError('The purchase order was changed by someone else. Please refresh and try again.', 409);
    await tx.purchaseOrderDelivery.create({
      data: {
        purchaseOrderId: po.id,
        deliveredAt: input.deliveredAt,
        notes: input.notes ?? null,
        lines,
        recordedById: user.id,
      },
    });
  });

  const actor = actorOf(po, user);
  notify(
    actor === 'company' ? po.vendorId : po.companyId,
    `A delivery was recorded on purchase order ${po.poNumber} (${after.progress}% delivered).`,
    'po_delivery',
  );
  return getPurchaseOrder(po.id, user);
};

export const renderPurchaseOrderPdf = async (id: string, user: User) => {
  const { po } = await loadForUser(id, user);
  return {
    fileName: `${po.poNumber}.pdf`,
    buffer: buildPurchaseOrderPdf({
      ...po,
      items: po.items as any,
      tender: { id: po.tender.id, title: po.tender.title },
    }),
  };
};

import { z } from 'zod';
import { ORDER_TYPES, PO_STATUSES } from '../services/purchaseOrder.utils';

const MAX_QTY = 1_000_000_000;
const MAX_PRICE = 1_000_000_000_000;

const ItemDto = z.object({
  description: z
    .string({ required_error: 'Item description is required' })
    .trim()
    .min(1, 'Item description is required')
    .max(300, 'Item description must be 300 characters or fewer'),
  unit: z.string().trim().max(30, 'Unit must be 30 characters or fewer').nullish(),
  quantity: z
    .number({ invalid_type_error: 'Quantity must be a number', required_error: 'Quantity is required' })
    .finite()
    .gt(0, 'Quantity must be greater than 0')
    .max(MAX_QTY, 'Quantity is too large'),
  unitPrice: z
    .number({ invalid_type_error: 'Unit price must be a number', required_error: 'Unit price is required' })
    .finite()
    .min(0, 'Unit price cannot be negative')
    .max(MAX_PRICE, 'Unit price is too large'),
  gstPercent: z
    .number({ invalid_type_error: 'GST % must be a number' })
    .finite()
    .min(0, 'GST % cannot be negative')
    .max(100, 'GST % cannot be more than 100')
    .default(0),
});

const optionalDate = z.preprocess(
  (v) => (v === '' || v === undefined ? null : v),
  z.coerce.date({ invalid_type_error: 'Invalid date' }).nullable(),
);

const optionalText = (label: string, max: number) =>
  z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
    z.string().trim().max(max, `${label} must be ${max} characters or fewer`).nullish(),
  );

const body = {
  orderType: z.enum(ORDER_TYPES, { errorMap: () => ({ message: 'Order type must be product or service' }) }),
  title: optionalText('Title', 150),
  items: z
    .array(ItemDto)
    .min(1, 'Add at least one item')
    .max(100, 'A purchase order can have at most 100 items'),
  issueDate: optionalDate,
  deliveryDate: optionalDate,
  paymentTerms: optionalText('Payment terms', 500),
  notes: optionalText('Notes', 2000),
};

const datesInOrder = (v: { issueDate?: Date | null; deliveryDate?: Date | null }) =>
  !v.issueDate || !v.deliveryDate || v.deliveryDate >= v.issueDate;
const datesMsg = { message: 'Delivery date cannot be before the issue date', path: ['deliveryDate'] };

export const CreatePurchaseOrderDto = z
  .object({
    tenderId: z.string({ required_error: 'Tender is required' }).regex(/^[a-f\d]{24}$/i, 'Invalid tender'),
    ...body,
  })
  .refine(datesInOrder, datesMsg);

export const UpdatePurchaseOrderDto = z.object(body).refine(datesInOrder, datesMsg);

export const PurchaseOrderStatusDto = z.object({
  status: z.enum(PO_STATUSES, { errorMap: () => ({ message: 'Invalid status' }) }),
});

export type CreatePurchaseOrderInput = z.infer<typeof CreatePurchaseOrderDto>;
export type UpdatePurchaseOrderInput = z.infer<typeof UpdatePurchaseOrderDto>;

export const AddDeliveryDto = z.object({
  deliveredAt: z.coerce
    .date({ invalid_type_error: 'Invalid delivery date', required_error: 'Delivery date is required' })
    .refine((d) => d.getTime() <= Date.now() + 24 * 3600 * 1000, 'Delivery date cannot be in the future'),
  notes: optionalText('Notes', 1000),
  lines: z
    .array(
      z.object({
        itemIndex: z.number().int().min(0),
        quantity: z.number({ invalid_type_error: 'Quantity must be a number' }).finite().gt(0, 'Quantity must be greater than 0').max(MAX_QTY),
      }),
    )
    .min(1, 'Enter a delivered quantity for at least one item')
    .max(100),
});
export type AddDeliveryInput = z.infer<typeof AddDeliveryDto>;

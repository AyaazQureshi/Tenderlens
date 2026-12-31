import { z } from 'zod';
import { SORT_OPTIONS } from '../services/tenderSearch';

export const CreateTenderDto = z.object({
  title: z.string().min(1, 'Title is required'),
  description: z.string().optional(),
  category: z.string().min(1, 'Category is required'),
  state: z.string().trim().max(100).optional(),
  cost: z.number().positive('Cost must be a positive number'),
  imageUrl: z.string().url('Invalid image URL').optional(),
  // ISO 8601 string from client, converted to Date in service
  deadline: z.string().datetime({ message: 'Deadline must be a valid ISO date string' }).optional(),
});

export const UpdateTenderDto = z.object({
  title: z.string().min(1).optional(),
  description: z.string().optional(),
  category: z.string().min(1).optional(),
  state: z.string().trim().max(100).optional(),
  cost: z.number().positive().optional(),
  imageUrl: z.string().url().optional(),
  deadline: z.string().datetime().optional(),
  // status not editable here — use /publish, /close, /cancel endpoints
});

export const ReviewTenderDto = z.object({
  rating: z.number().int().min(1).max(5),
});

export const CreateBidDto = z.object({
  amount: z.number().positive('Bid amount must be a positive number'),
  message: z.string().max(1000).optional(),
});

export const QuestionDto = z.object({
  text: z.string().min(1, 'Question text is required').max(500),
});

export const AnswerDto = z.object({
  text: z.string().min(1, 'Answer text is required').max(1000),
});

// ─── GET /tenders query string ────────────────────────────────────────────────
// Repeated params (?category=a&category=b) arrive as arrays, a single one as a string.
const stringList = z
  .union([z.string(), z.array(z.string())])
  .optional()
  .transform((v) =>
    (v === undefined ? [] : Array.isArray(v) ? v : [v]).map((s) => s.trim()).filter(Boolean),
  )
  .refine((list) => list.length <= 25, 'Too many values');

const budgetBound = z
  .union([z.string(), z.number()])
  .optional()
  .transform((v) => (v === undefined || v === '' ? undefined : Number(v)))
  .refine((n) => n === undefined || (Number.isFinite(n) && n >= 0), 'Budget must be a non-negative number');

const dateBound = z
  .string()
  .trim()
  .optional()
  .transform((v) => v || undefined)
  .refine(
    (v) => v === undefined || /^\d{4}-\d{2}-\d{2}$/.test(v) || !Number.isNaN(new Date(v).getTime()),
    'Invalid date',
  );

export const TenderListQueryDto = z
  .object({
    page: z.coerce.number().int().min(1).catch(1),
    limit: z.coerce.number().int().min(1).max(100).catch(20),
    q: z.string().trim().max(100, 'Search text must be 100 characters or fewer').optional(),
    category: stringList,
    state: stringList,
    authority: stringList,
    status: z.string().trim().optional(),
    minBudget: budgetBound,
    maxBudget: budgetBound,
    deadlineFrom: dateBound,
    deadlineTo: dateBound,
    sort: z.enum(SORT_OPTIONS).catch('newest'),
  })
  .refine((v) => v.minBudget === undefined || v.maxBudget === undefined || v.minBudget <= v.maxBudget, {
    message: 'Minimum budget cannot be greater than maximum budget',
    path: ['minBudget'],
  });

export type TenderListQuery = z.infer<typeof TenderListQueryDto>;

export type CreateTenderInput = z.infer<typeof CreateTenderDto>;
export type UpdateTenderInput = z.infer<typeof UpdateTenderDto>;
export type ReviewTenderInput = z.infer<typeof ReviewTenderDto>;
export type CreateBidInput = z.infer<typeof CreateBidDto>;
export type QuestionInput = z.infer<typeof QuestionDto>;
export type AnswerInput = z.infer<typeof AnswerDto>;
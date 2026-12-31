import { z } from 'zod';

export const UpdateChecklistItemDto = z
  .object({
    status: z.enum(['pending', 'prepared', 'not_applicable']).optional(),
    notes: z.string().max(2000, 'Notes must be 2000 characters or fewer').optional(),
  })
  .refine((v) => v.status !== undefined || v.notes !== undefined, { message: 'Provide status and/or notes' });

export type UpdateChecklistItemInput = z.infer<typeof UpdateChecklistItemDto>;

import { z } from 'zod';

export const AskTenderDto = z.object({
  question: z
    .string()
    .trim()
    .min(3, 'Question must be at least 3 characters')
    .max(500, 'Question must be 500 characters or fewer'),
});

export type AskTenderInput = z.infer<typeof AskTenderDto>;

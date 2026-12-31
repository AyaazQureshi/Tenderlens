import { z } from 'zod';

/** Upper bound for any money input, in ₹ lakhs (10,000,000 lakh = ₹1 lakh crore). */
export const MAX_AMOUNT_LAKHS = 10_000_000;
/** Percentages are limited to 0–100. */
export const MAX_PERCENT = 100;

const fieldLabels = {
  materialCost: 'Material cost',
  labourCost: 'Labour cost',
  transportCost: 'Transportation cost',
  equipmentCost: 'Equipment cost',
  otherExpenses: 'Other expenses',
  overheadPercent: 'Overhead %',
  profitPercent: 'Profit margin %',
  gstPercent: 'GST %',
} as const;

// `null` (or omitted) = "not entered". It is stored as null — never defaulted to 0 or to a tax rate.
const amount = (label: string) =>
  z
    .number({ invalid_type_error: `${label} must be a number` })
    .finite(`${label} must be a valid number`)
    .min(0, `${label} cannot be negative`)
    .max(MAX_AMOUNT_LAKHS, `${label} is too large`)
    .nullable()
    .optional()
    .transform((v) => v ?? null);

const percent = (label: string) =>
  z
    .number({ invalid_type_error: `${label} must be a number` })
    .finite(`${label} must be a valid number`)
    .min(0, `${label} cannot be negative`)
    .max(MAX_PERCENT, `${label} cannot be more than ${MAX_PERCENT}%`)
    .nullable()
    .optional()
    .transform((v) => v ?? null);

export const BidCostScenarioDto = z.object({
  name: z
    .string({ required_error: 'Scenario name is required' })
    .trim()
    .min(1, 'Scenario name is required')
    .max(80, 'Scenario name must be 80 characters or fewer'),
  notes: z.string().max(1000, 'Notes must be 1000 characters or fewer').optional().default(''),
  materialCost: amount(fieldLabels.materialCost),
  labourCost: amount(fieldLabels.labourCost),
  transportCost: amount(fieldLabels.transportCost),
  equipmentCost: amount(fieldLabels.equipmentCost),
  otherExpenses: amount(fieldLabels.otherExpenses),
  overheadPercent: percent(fieldLabels.overheadPercent),
  profitPercent: percent(fieldLabels.profitPercent),
  gstPercent: percent(fieldLabels.gstPercent),
});

export type BidCostScenarioInput = z.infer<typeof BidCostScenarioDto>;

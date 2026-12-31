import { z } from 'zod';
import { DOCUMENT_TYPE_VALUES, ENTITY_TYPES } from '../rag/eligibility';

const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN_RE = /^[A-Z]{5}\d{4}[A-Z]$/;
const UDYAM_RE = /^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/;

const blank = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? null : v);
const upper = (v: unknown) => (typeof v === 'string' ? v.trim().toUpperCase() : v);

const text = (label: string, max: number) =>
  z.preprocess(blank, z.string().trim().max(max, `${label} must be ${max} characters or fewer`).nullish().transform((v) => v ?? null));

const optNumber = (label: string, max: number) =>
  z.preprocess(
    (v) => (v === '' || v === undefined ? null : v),
    z.number({ invalid_type_error: `${label} must be a number` }).finite().min(0, `${label} cannot be negative`).max(max, `${label} is too large`).nullable(),
  );

const optDate = (label: string) =>
  z.preprocess(
    (v) => (v === '' || v === undefined ? null : v),
    z.string().regex(/^\d{4}-\d{2}-\d{2}$/, `${label} must be a valid date`).refine((s) => !Number.isNaN(Date.parse(s)), `${label} must be a valid date`).nullable(),
  );

const optBool = z.preprocess((v) => (v === '' || v === undefined ? null : v), z.boolean().nullable());

const thisYear = new Date().getUTCFullYear();

export const ProfileDto = z.object({
  companyName: z.string({ required_error: 'Company name is required' }).trim().min(1, 'Company name is required').max(150, 'Company name must be 150 characters or fewer'),
  registrationType: z.preprocess(blank, z.enum(ENTITY_TYPES, { errorMap: () => ({ message: 'Invalid registration type' }) }).nullable().default(null)),
  registrationNumber: text('Registration number', 60),
  registrationDate: optDate('Registration date'),
  registeredState: text('State', 60),
  yearsExperience: optNumber('Years of experience', 100),
  annualTurnoverLakh: optNumber('Annual turnover', 100_000_000),
  gstRegistered: optBool,
  gstNumber: z.preprocess((v) => upper(blank(v)), z.string().regex(GSTIN_RE, 'GSTIN format is invalid (15 characters, e.g. 27ABCDE1234F1Z5)').nullish().transform((v) => v ?? null)),
  panNumber: z.preprocess((v) => upper(blank(v)), z.string().regex(PAN_RE, 'PAN format is invalid (e.g. ABCDE1234F)').nullish().transform((v) => v ?? null)),
  msmeRegistered: optBool,
  udyamNumber: z.preprocess((v) => upper(blank(v)), z.string().regex(UDYAM_RE, 'Udyam number format is invalid (e.g. UDYAM-MH-01-0000001)').nullish().transform((v) => v ?? null)),
  certifications: z
    .array(
      z.object({
        name: z.string().trim().min(1, 'Certification name is required').max(100, 'Certification name must be 100 characters or fewer'),
        number: text('Certificate number', 60),
        validTill: optDate('Valid-till date'),
      }),
    )
    .max(30, 'At most 30 certifications')
    .default([]),
  projects: z
    .array(
      z.object({
        name: z.string().trim().min(1, 'Project name is required').max(150, 'Project name must be 150 characters or fewer'),
        client: text('Client', 150),
        valueLakh: optNumber('Project value', 100_000_000),
        year: z.preprocess(
          (v) => (v === '' || v === undefined ? null : v),
          z.number().int('Year must be a whole number').min(1950, 'Invalid year').max(thisYear + 1, 'Invalid year').nullable(),
        ),
        similar: z.boolean().default(false),
      }),
    )
    .max(30, 'At most 30 projects')
    .default([]),
  documentsHeld: z.array(z.enum(DOCUMENT_TYPE_VALUES as [string, ...string[]])).max(20).default([]).transform((a) => [...new Set(a)]),
});

export const SaveEligibilityDto = z.object({ profile: ProfileDto });

export type ProfileInput = z.infer<typeof ProfileDto>;

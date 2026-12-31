import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

// Treat `FOO=` (blank) in .env the same as FOO being unset.
const blankToUndefined = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);

const envSchema = z.object({
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  USER_ACCESS_SECRET: z.string().min(1, 'USER_ACCESS_SECRET is required'),
  PORT: z.string().default('5000'),
  NODE_ENV: z.enum(['development', 'production']).default('development'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  CLOUDINARY_CLOUD_NAME: z.string().min(1, 'CLOUDINARY_CLOUD_NAME is required'),
  CLOUDINARY_API_KEY: z.string().min(1, 'CLOUDINARY_API_KEY is required'),
  CLOUDINARY_API_SECRET: z.string().min(1, 'CLOUDINARY_API_SECRET is required'),

  // ── "Ask This Tender" (RAG) ────────────────────────────────────────────────
  // Optional so the rest of the API still boots without AI configured; the RAG
  // endpoints respond 503 until OPENAI_API_KEY is set.
  OPENAI_API_KEY: z.preprocess(blankToUndefined, z.string().optional()),
  // Optional: point at any OpenAI-compatible endpoint (Azure/OpenRouter/self-hosted).
  OPENAI_BASE_URL: z.preprocess(blankToUndefined, z.string().url().optional()),
  OPENAI_EMBEDDING_MODEL: z.preprocess(blankToUndefined, z.string().min(1).default('text-embedding-3-small')),
  OPENAI_CHAT_MODEL: z.preprocess(blankToUndefined, z.string().min(1).default('gpt-4o-mini')),
  // Minimum hybrid relevance score (cosine + small lexical bonus) a passage needs
  // before it is shown to the LLM. Below this we answer "not found" without an LLM call.
  RAG_MIN_SIMILARITY: z.preprocess(blankToUndefined, z.coerce.number().min(0).max(1).default(0.2)),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('❌ Invalid environment variables:');
  parsed.error.errors.forEach((e) => console.error(` - ${e.path.join('.')}: ${e.message}`));
  process.exit(1);
}

export const env = parsed.data;

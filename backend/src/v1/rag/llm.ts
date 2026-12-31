import OpenAI from 'openai';
import { env } from '../config/env';
import { AppError } from '../../utils/errors';

let client: OpenAI | null = null;

export const isAiConfigured = (): boolean => Boolean(env.OPENAI_API_KEY);

export const assertAiConfigured = (): void => {
  if (!isAiConfigured()) {
    throw new AppError('AI features are not configured on this server.', 503);
  }
};

const getClient = (): OpenAI => {
  assertAiConfigured();
  if (!client) {
    client = new OpenAI({
      apiKey: env.OPENAI_API_KEY,
      baseURL: env.OPENAI_BASE_URL,
      timeout: 60_000,
      maxRetries: 2,
    });
  }
  return client;
};

/** Test hook: drop the cached client so a changed environment is picked up. */
export const resetLlmClientForTests = (): void => {
  client = null;
};

/**
 * Provider error messages can contain fragments of the API key or request content, so
 * they are never forwarded to API clients or stored. Only the HTTP status is used.
 */
export const toSafeAiError = (err: unknown, action: 'embedding' | 'answering'): AppError => {
  if (err instanceof AppError) return err;
  const status = (err as { status?: number })?.status;
  console.error(`[rag] ${action} request failed`, { status, name: (err as Error)?.name });

  if (status === 401 || status === 403) {
    return new AppError('The AI service rejected the server credentials. Contact the administrator.', 502);
  }
  if (status === 429) {
    return new AppError('The AI service is rate-limited or out of quota. Please try again shortly.', 503);
  }
  if (status === 400 || status === 404) {
    return new AppError('The AI service rejected the request. Check the configured model names.', 502);
  }
  return new AppError('The AI service is temporarily unavailable. Please try again.', 502);
};

const EMBED_BATCH_SIZE = 64;
const MAX_EMBED_INPUT_CHARS = 8000;

/** Embed texts in batches. Output order matches input order. */
export const embedTexts = async (texts: string[], model: string): Promise<number[][]> => {
  if (texts.length === 0) return [];
  const openai = getClient();
  const vectors: number[][] = [];

  for (let i = 0; i < texts.length; i += EMBED_BATCH_SIZE) {
    const batch = texts.slice(i, i + EMBED_BATCH_SIZE).map((t) => t.slice(0, MAX_EMBED_INPUT_CHARS));
    let res;
    try {
      res = await openai.embeddings.create({ model, input: batch });
    } catch (err) {
      throw toSafeAiError(err, 'embedding');
    }

    if (!res.data || res.data.length !== batch.length) {
      console.error('[rag] embedding response size mismatch', { expected: batch.length, got: res.data?.length });
      throw new AppError('The AI service returned an unexpected embedding response.', 502);
    }
    // The API tags each vector with its input index; do not assume the order.
    const ordered = [...res.data].sort((a, b) => a.index - b.index);
    for (const item of ordered) vectors.push(item.embedding);
  }
  return vectors;
};

export interface ChatMessage {
  role: 'system' | 'user';
  content: string;
}

/** Deterministic chat completion used for grounded answers. */
export const chatComplete = async (
  messages: ChatMessage[],
  model: string,
  options: { maxTokens?: number } = {},
): Promise<string> => {
  const openai = getClient();
  try {
    const res = await openai.chat.completions.create({
      model,
      messages,
      temperature: 0,
      max_tokens: options.maxTokens ?? 700,
    });
    return res.choices?.[0]?.message?.content?.trim() ?? '';
  } catch (err) {
    throw toSafeAiError(err, 'answering');
  }
};

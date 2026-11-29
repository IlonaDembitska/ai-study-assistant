/**
 * Вибір моделі для асистента. Обидва шляхи — через Chat Completions-сумісний ендпоінт,
 * тому підходить адаптер chatCompletionsModel з Лаб. 1.
 *   STUDY_PROVIDER=gemini (за замовчуванням) — Gemini Free tier, ключ GEMINI_API_KEY.
 *   STUDY_PROVIDER=ollama — локальна модель (OLLAMA_MODEL, типово qwen3.5:4b), без ключа і без квоти.
 */
import { chatCompletionsModel, type Fetch } from '../agent/adapters';
import type { Model } from '../agent/agent-loop';

export const GEMINI_OPENAI_URL = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
export const DEFAULT_GEMINI_MODEL = 'gemini-3.1-flash-lite';
export const DEFAULT_OLLAMA_MODEL = 'qwen3.5:4b';

export interface PickedModel {
  readonly provider: 'gemini' | 'ollama';
  readonly id: string;
  readonly model: Model;
}

type Env = Readonly<Record<string, string | undefined>>;

const nonEmpty = (v: string | undefined): string | undefined => (v === undefined || v.trim() === '' ? undefined : v.trim());

export function pickModel(env: Env = process.env, fetchImpl?: Fetch): PickedModel {
  const provider = nonEmpty(env.STUDY_PROVIDER) ?? 'gemini';
  const withFetch = fetchImpl === undefined ? {} : { fetch: fetchImpl };
  if (provider === 'ollama') {
    const id = nonEmpty(env.OLLAMA_MODEL) ?? DEFAULT_OLLAMA_MODEL;
    const base = nonEmpty(env.OLLAMA_BASE_URL) ?? 'http://localhost:11434';
    return { provider, id, model: chatCompletionsModel({ url: `${base}/v1/chat/completions`, model: id, ...withFetch }) };
  }
  if (provider !== 'gemini') throw new Error(`STUDY_PROVIDER=${provider}: підтримуються gemini або ollama`);
  const key = nonEmpty(env.GEMINI_API_KEY);
  if (key === undefined) throw new Error('немає GEMINI_API_KEY у .env.local — або додайте ключ, або STUDY_PROVIDER=ollama');
  const id = nonEmpty(env.STUDY_MODEL) ?? DEFAULT_GEMINI_MODEL;
  return {
    provider,
    id,
    model: chatCompletionsModel({ url: GEMINI_OPENAI_URL, model: id, headers: { authorization: `Bearer ${key}` }, ...withFetch }),
  };
}

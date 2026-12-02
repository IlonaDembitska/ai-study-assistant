/**
 * Ембедер Gemini для ЖИВОГО демо на Vercel (Ollama там немає).
 * Той самий інтерфейс Embedder, що й ollamaEmbedder. Вектори 768 вимірів, косинус рахує cosine() у search.ts.
 * УВАГА: поріг відмови 0,72 відкалібровано для embeddinggemma, тут він інший (див. LIVE_REFUSE_BELOW).
 */
import type { Embedder } from './embed';

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export interface GeminiEmbedderOptions {
  readonly apiKey: string;
  readonly model?: string;
  readonly dimensions?: number;
  readonly fetch?: FetchLike;
}

export function geminiEmbedder(opts: GeminiEmbedderOptions): Embedder {
  const model = opts.model ?? 'gemini-embedding-001';
  const dimensions = opts.dimensions ?? 768;
  const send: FetchLike = opts.fetch ?? ((url, init) => fetch(url, init));
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:batchEmbedContents`;

  const call = async (input: readonly string[]): Promise<number[][]> => {
    const res = await send(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': opts.apiKey },
      body: JSON.stringify({
        requests: input.map((text) => ({
          model: `models/${model}`,
          content: { parts: [{ text }] },
          outputDimensionality: dimensions,
        })),
      }),
    });
    if (!res.ok) {
      let detail = '';
      try {
        detail = ((await res.json()) as { error?: { message?: string } }).error?.message ?? '';
      } catch {
        // тіла немає — лишаємо тільки код
      }
      throw new Error(`gemini embeddings HTTP ${res.status}${detail === '' ? '' : `: ${detail.slice(0, 200)}`}`);
    }
    const data: unknown = await res.json();
    const items = (data as { embeddings?: { values?: unknown }[] }).embeddings;
    if (!Array.isArray(items) || items.length !== input.length) {
      throw new Error(`gemini embeddings: очікував ${input.length} векторів`);
    }
    return items.map((item) => {
      const v = item.values;
      if (!Array.isArray(v) || v.length !== dimensions) throw new Error(`gemini embeddings: розмірність не ${dimensions}`);
      return v as number[];
    });
  };

  return {
    id: `gemini:${model}`,
    dimensions,
    embedDocuments: call,
    embedQuery: async (text) => {
      const [v] = await call([text]);
      if (!v) throw new Error('gemini embeddings: порожня відповідь');
      return v;
    },
  };
}

import { describe, expect, it } from 'vitest';

import { geminiEmbedder } from '../src/rag/embed-gemini';
import { allow } from '../src/web/live';

const okFetch = (dims: number) => async (_url: string, init: RequestInit): Promise<Response> => {
  const n = (JSON.parse(String(init.body)) as { requests: unknown[] }).requests.length;
  const embeddings = Array.from({ length: n }, () => ({ values: new Array<number>(dims).fill(0.1) }));
  return new Response(JSON.stringify({ embeddings }), { status: 200 });
};

describe('geminiEmbedder', () => {
  it('повертає вектори потрібної розмірності й надсилає ключ у заголовку', async () => {
    let header = '';
    const e = geminiEmbedder({
      apiKey: 'test-key',
      dimensions: 4,
      fetch: async (url, init) => {
        header = String((init.headers as Record<string, string>)['x-goog-api-key']);
        return okFetch(4)(url, init);
      },
    });
    const v = await e.embedDocuments(['a', 'b']);
    expect(v).toHaveLength(2);
    expect(v[0]).toHaveLength(4);
    expect(header).toBe('test-key');
    expect(e.id).toBe('gemini:gemini-embedding-001');
  });

  it('падає, коли розмірність відповіді інша', async () => {
    const e = geminiEmbedder({ apiKey: 'k', dimensions: 4, fetch: okFetch(3) });
    await expect(e.embedQuery('x')).rejects.toThrow();
  });

  it('падає з кодом, коли сервер повертає помилку', async () => {
    const e = geminiEmbedder({ apiKey: 'k', fetch: async () => new Response('{}', { status: 429 }) });
    await expect(e.embedQuery('x')).rejects.toThrow('429');
  });
});

describe('allow (ліміти демо)', () => {
  it('обмежує кількість запитів з однієї адреси', () => {
    const now = Date.UTC(2026, 11, 2, 12, 0, 0);
    const results = Array.from({ length: 9 }, () => allow('1.2.3.4', now));
    expect(results.slice(0, 8).every((r) => r === 'ok')).toBe(true);
    expect(results[8]).toBe('ip');
  });
});

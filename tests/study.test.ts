/**
 * Тести курсової без мережі: підроблений ембедер (src/rag/embed.ts) і підроблена модель зі сценарієм ходів.
 * Перевіряють наскрізний сценарій, повтор після невалідної схеми, відмову, обидві зупинки за бюджетом,
 * помилку інструмента як результат і базовий варіант.
 */
import { describe, expect, it } from 'vitest';

import type { Model, ModelTurn } from '../src/agent/agent-loop';
import { chunkDocument } from '../src/rag/chunk';
import { fakeEmbedder } from '../src/rag/embed';
import type { IndexedChunk, IndexFile } from '../src/rag/store';
import { askStudyAssistant } from '../src/study/assistant';
import { baselineSearch } from '../src/study/baseline';
import { baselinePass, median, parseQueries, systemPass } from '../src/study/evals';
import { pickModel } from '../src/study/model';
import { StudyOutput } from '../src/study/schema';
import { createStudyTools, NOTHING_FOUND } from '../src/study/tools';

const embedder = fakeEmbedder();

async function makeIndex(): Promise<IndexFile> {
  const docs = {
    'rag-notes': '# RAG\n\n## Злиття\n\nReciprocal Rank Fusion складає 1/(k + ранг) по кожному списку, k дорівнює 60.',
    'loop-notes': '# Агентний цикл\n\n## Зупинка\n\nЦикл зупиняють ліміт кроків і бюджет токенів.',
  };
  const chunks: IndexedChunk[] = [];
  for (const [id, text] of Object.entries(docs)) {
    const parts = chunkDocument(id, text);
    const vectors = await embedder.embedDocuments(parts.map((p) => p.text));
    parts.forEach((p, i) => chunks.push({ ...p, vector: vectors[i] ?? [] }));
  }
  return {
    version: 1,
    builtAt: '2026-11-29T00:00:00Z',
    embedder: embedder.id,
    dimensions: embedder.dimensions,
    rule: { maxChars: 1200, minChars: 200, overlapChars: 120 },
    normalization: 'test',
    documents: Object.keys(docs).map((id) => ({ id, path: `${id}.md`, chars: 0, sha256: '' })),
    chunks,
  };
}

const usage = { inputTokens: 100, cachedTokens: 0, outputTokens: 20 };

/** Модель, що повертає заздалегідь задані ходи; останній повторюється. */
function scripted(turns: readonly ModelTurn[]): Model & { calls: number } {
  const state = { calls: 0 };
  const model: Model = async () => {
    const t = turns[Math.min(state.calls, turns.length - 1)];
    state.calls += 1;
    if (!t) throw new Error('порожній сценарій');
    return t;
  };
  Object.defineProperty(model, 'calls', { get: () => state.calls });
  return model as Model & { calls: number };
}

const searchCall = (query: string): ModelTurn => ({
  text: '',
  calls: [{ id: `c-${query}`, name: 'search_materials', input: { query } }],
  usage,
});
const final = (o: unknown): ModelTurn => ({ text: JSON.stringify(o), calls: [], usage });

describe('наскрізний сценарій: цикл → пошук → відповідь за схемою', () => {
  it('відповідає з цитатою виданого фрагмента', async () => {
    const index = await makeIndex();
    const model = scripted([
      searchCall('Reciprocal Rank Fusion k'),
      final({ kind: 'answer', answer: 'k = 60 [rag-notes#0000]', citations: ['rag-notes#0000'] }),
    ]);
    const r = await askStudyAssistant('Яке k у RRF?', { model, index, embedder, refuseBelow: 0 });
    expect(r.stop).toBe('done');
    if (r.stop !== 'done') return;
    expect(r.output.kind).toBe('answer');
    expect(r.served).toContain('rag-notes#0000');
    expect(r.steps).toBe(2);
  });

  it('цитата на невиданий фрагмент → схема відхиляє → модель виправляється', async () => {
    const index = await makeIndex();
    const model = scripted([
      searchCall('Reciprocal Rank Fusion'),
      final({ kind: 'answer', answer: 'вигадка [rag-notes#0009]', citations: ['rag-notes#0009'] }),
      final({ kind: 'answer', answer: 'k = 60 [rag-notes#0000]', citations: ['rag-notes#0000'] }),
    ]);
    const r = await askStudyAssistant('Що таке RRF?', { model, index, embedder, refuseBelow: 0, maxSteps: 5 });
    expect(r.stop).toBe('done');
    expect(r.steps).toBe(3);
  });

  it('пошук нічого не знайшов → відмова', async () => {
    const index = await makeIndex();
    const tools = createStudyTools({ index, embedder, refuseBelow: 0.99 });
    const search = tools.tools.find((t) => t.name === 'search_materials');
    const res = await search?.run({ query: 'столиця Австралії' });
    expect(res?.content.startsWith(NOTHING_FOUND)).toBe(true);
    expect(tools.served.size).toBe(0);
  });

  it('зупиняється за лімітом кроків, якщо модель не доходить до відповіді', async () => {
    const index = await makeIndex();
    const model = scripted([searchCall('цикл')]);
    const r = await askStudyAssistant('Розкажи про цикл', { model, index, embedder, maxSteps: 3, refuseBelow: 0 });
    expect(r.stop).toBe('max-steps');
    expect(model.calls).toBe(3);
  });

  it('зупиняється за бюджетом токенів', async () => {
    const index = await makeIndex();
    const model = scripted([searchCall('цикл')]);
    const r = await askStudyAssistant('Розкажи про цикл', { model, index, embedder, tokenBudget: 200, refuseBelow: 0 });
    expect(r.stop).toBe('token-budget');
    expect(r.usage.inputTokens + r.usage.outputTokens).toBeGreaterThanOrEqual(200);
  });

  it('невалідний вхід інструмента повертається як помилка-результат, а не виняток', async () => {
    const index = await makeIndex();
    const { tools } = createStudyTools({ index, embedder });
    const res = await tools.find((t) => t.name === 'search_materials')?.run({ query: 1 });
    expect(res?.outcome).toBe('error');
  });
});

describe('схема виводу', () => {
  it('тест вимагає рівно 4 варіанти і джерело', () => {
    const q = { question: 'Яке k?', options: ['1', '60', '10', '0'], correct: 1, source: 'rag-notes#0000' };
    expect(StudyOutput.safeParse({ kind: 'quiz', topic: 'RAG', questions: [q, q, q] }).success).toBe(true);
    expect(
      StudyOutput.safeParse({ kind: 'quiz', topic: 'RAG', questions: [{ ...q, options: ['1', '2'] }, q, q] }).success,
    ).toBe(false);
  });

  it('відповідь без цитат не проходить', () => {
    expect(StudyOutput.safeParse({ kind: 'answer', answer: 'так', citations: [] }).success).toBe(false);
  });
});

describe('базовий варіант і оцінювання', () => {
  it('підрядок знаходить конспект або повертає null', async () => {
    const index = await makeIndex();
    expect(baselineSearch(index, 'Reciprocal Rank Fusion')?.docId).toBe('rag-notes');
    expect(baselineSearch(index, 'борщ рецепт')).toBeNull();
  });

  it('systemPass і baselinePass рахують за must_cite', async () => {
    const index = await makeIndex();
    const [q] = parseQueries('{"id":"t1","query":"RRF","expected":"answer","must_cite":["rag-notes"],"tags":[]}');
    if (!q) throw new Error('немає запиту');
    const done = {
      stop: 'done' as const,
      output: { kind: 'answer' as const, answer: 'x', citations: ['rag-notes#0000'] },
      steps: 2,
      usage,
      served: ['rag-notes#0000'],
      bestCosines: [],
    };
    expect(systemPass(q, done, index)).toBe(true);
    expect(baselinePass(q, { chunkId: 'loop-notes#0000', docId: 'loop-notes', matched: 1 })).toBe(false);
    expect(median([3, 1, 2])).toBe(2);
  });
});

describe('вибір моделі', () => {
  it('без ключа Gemini дає зрозумілу помилку, а ollama працює без ключа', () => {
    expect(() => pickModel({})).toThrow(/GEMINI_API_KEY/);
    expect(pickModel({ STUDY_PROVIDER: 'ollama' }).id).toBe('qwen3.5:4b');
  });
});

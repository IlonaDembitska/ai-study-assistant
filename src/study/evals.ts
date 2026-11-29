/** Чисті функції оцінювання (без мережі): чи пройшов запит еталонного набору. Тестуються в CI. */
import { z } from 'zod';

import type { IndexFile } from '../rag/store';
import type { AssistantResult } from './assistant';
import type { BaselineHit } from './baseline';
import { citedIds } from './schema';

export const EvalQuery = z.object({
  id: z.string().min(1),
  query: z.string().min(1),
  expected: z.enum(['answer', 'refusal', 'quiz']),
  must_cite: z.array(z.string()),
  tags: z.array(z.string()),
});
export type EvalQuery = z.infer<typeof EvalQuery>;

export function parseQueries(jsonl: string): EvalQuery[] {
  return jsonl
    .split('\n')
    .filter((l) => l.trim() !== '')
    .map((l, i) => {
      const r = EvalQuery.safeParse(JSON.parse(l));
      if (!r.success) throw new Error(`рядок ${i + 1}: ${z.prettifyError(r.error)}`);
      return r.data;
    });
}

const docOf = (index: IndexFile, chunkId: string): string | undefined => index.chunks.find((c) => c.id === chunkId)?.docId;

/** Система пройшла запит: правильний вид виводу + (для answer/quiz) хоч одна цитата з must_cite-документа. */
export function systemPass(q: EvalQuery, r: AssistantResult, index: IndexFile): boolean {
  if (r.stop !== 'done') return false;
  if (r.output.kind !== q.expected) return false;
  if (q.expected === 'refusal') return true;
  return citedIds(r.output).some((id) => q.must_cite.includes(docOf(index, id) ?? ''));
}

/** Базовий варіант пройшов: answer — перший знайдений фрагмент із must_cite; refusal — нічого не знайдено; quiz — не вміє. */
export function baselinePass(q: EvalQuery, hit: BaselineHit | null): boolean {
  if (q.expected === 'quiz') return false;
  if (q.expected === 'refusal') return hit === null;
  return hit !== null && q.must_cite.includes(hit.docId);
}

export function median(xs: readonly number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? (s[mid] ?? 0) : ((s[mid - 1] ?? 0) + (s[mid] ?? 0)) / 2;
}

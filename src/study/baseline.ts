/**
 * БАЗОВИЙ ВАРІАНТ — без агентного ШІ: пошук за підрядком.
 * Беремо слова запиту (довші за 3 літери), шукаємо перший фрагмент, у якому їх найбільше.
 * Жодного збігу — «відмова». Тестів не складає. З ним порівнюється система в evals/.
 */
import { tokenize } from '../rag/bm25';
import type { IndexFile } from '../rag/store';

export interface BaselineHit {
  readonly chunkId: string;
  readonly docId: string;
  readonly matched: number;
}

export function baselineSearch(index: IndexFile, query: string): BaselineHit | null {
  const words = [...new Set(tokenize(query).filter((w) => w.length > 3))];
  let best: BaselineHit | null = null;
  for (const c of index.chunks) {
    const text = c.text.toLowerCase();
    const matched = words.filter((w) => text.includes(w)).length;
    if (matched > 0 && (best === null || matched > best.matched)) best = { chunkId: c.id, docId: c.docId, matched };
  }
  return best;
}

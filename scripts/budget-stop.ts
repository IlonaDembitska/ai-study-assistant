/**
 * Доказ, що бюджет зупиняє прогін сам: те саме питання з лімітом 1 хід і з бюджетом 500 токенів.
 *   npm run budget-stop
 * Результат — docs/traces/budget-stop.json.
 */
import { writeFileSync } from 'node:fs';

import { ollamaEmbedder } from '../src/rag/embed';
import { loadIndex } from '../src/rag/store';
import { askStudyAssistant } from '../src/study/assistant';
import { pickModel } from '../src/study/model';
import { loadLocalEnv } from './env';

const QUESTION = 'Порівняй пошук за ембедінгами, BM25 і RRF і поясни, як вони працюють разом.';

async function main(): Promise<void> {
  loadLocalEnv();
  const embedder = ollamaEmbedder();
  const index = loadIndex('data/index.json', embedder);
  const picked = pickModel();
  const runs = [];
  for (const limits of [{ maxSteps: 1 }, { tokenBudget: 500 }]) {
    const r = await askStudyAssistant(QUESTION, { model: picked.model, index, embedder, ...limits });
    runs.push({ limits, stop: r.stop, steps: r.steps, usage: r.usage, served: r.served });
    console.log(`${JSON.stringify(limits)} → зупинка: ${r.stop}, ходів ${r.steps}, токени вх ${r.usage.inputTokens} / вих ${r.usage.outputTokens}`);
  }
  writeFileSync(
    'docs/traces/budget-stop.json',
    `${JSON.stringify({ question: QUESTION, model: `${picked.provider}:${picked.id}`, at: new Date().toISOString(), runs }, null, 2)}\n`,
  );
  console.log('Записано: docs/traces/budget-stop.json');
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});

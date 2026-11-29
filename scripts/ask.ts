/**
 * Живий прогін наскрізного сценарію однією командою:
 *   npm run ask -- "Що таке RRF?"
 *   npm run ask -- "Склади тест з 3 питань про MCP"
 * Ембедінг запиту — локальна Ollama (той самий ембедер, що й індекс); модель — Gemini або Ollama (src/study/model.ts).
 */
import { appendFileSync, mkdirSync } from 'node:fs';
import { performance } from 'node:perf_hooks';

import { renderCitation } from '../src/rag/cite';
import { ollamaEmbedder } from '../src/rag/embed';
import { loadIndex } from '../src/rag/store';
import { askStudyAssistant } from '../src/study/assistant';
import { pickModel } from '../src/study/model';
import { citedIds } from '../src/study/schema';
import { loadLocalEnv } from './env';

async function main(): Promise<void> {
  loadLocalEnv();
  const question = process.argv.slice(2).join(' ').trim();
  if (question === '') throw new Error('використання: npm run ask -- "питання"');

  const embedder = ollamaEmbedder();
  const index = loadIndex('data/index.json', embedder);
  const picked = pickModel();
  const session = `ask-${new Date().toISOString()}`;
  mkdirSync('.agent-log', { recursive: true });
  const logFile = `.agent-log/study-${new Date().toISOString().slice(0, 10)}.jsonl`;

  const t0 = performance.now();
  const r = await askStudyAssistant(question, {
    model: picked.model,
    index,
    embedder,
    session,
    log: (e) => appendFileSync(logFile, `${JSON.stringify(e)}\n`),
  });
  const ms = Math.round(performance.now() - t0);

  console.log(`Питання: ${question}`);
  console.log(`Модель: ${picked.provider}:${picked.id}`);
  console.log(`Зупинка: ${r.stop} · ходів ${r.steps} · токени вх ${r.usage.inputTokens} / вих ${r.usage.outputTokens} · ${ms} мс`);
  console.log(`Пошук видав: ${r.served.join(', ') || '—'}`);
  if (r.stop !== 'done') {
    console.log('\nВідповіді немає: цикл зупинено за лімітом (див. src/study/assistant.ts, MAX_STEPS / TOKEN_BUDGET).');
    return;
  }
  const o = r.output;
  if (o.kind === 'answer') console.log(`\nВідповідь:\n${o.answer}`);
  if (o.kind === 'refusal') console.log(`\nВідмова: ${o.reason}`);
  if (o.kind === 'quiz') {
    console.log(`\nТест: ${o.topic}`);
    o.questions.forEach((q, i) => {
      console.log(`\n${i + 1}. ${q.question}`);
      q.options.forEach((opt, j) => console.log(`   ${j === q.correct ? '✔' : ' '} ${String.fromCharCode(65 + j)}) ${opt}`));
      console.log(`   джерело: [${q.source}]`);
    });
  }
  const byId = new Map(index.chunks.map((c) => [c.id, c]));
  const cites = [...new Set(citedIds(o))];
  if (cites.length > 0) {
    console.log('\nДжерела:');
    for (const id of cites) {
      const c = byId.get(id);
      console.log(`  ${c ? renderCitation(c) : id}`);
    }
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});

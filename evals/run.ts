/**
 * Прогін еталонного набору: система проти базового варіанта.
 *   npm run evals                      — увесь набір, Gemini
 *   STUDY_PROVIDER=ollama npm run evals — локальна модель
 *   npm run evals -- --limit 3          — перші 3 запити (перевірка, що все працює)
 * Пише трасу docs/traces/eval-<час>.jsonl (по рядку на запит) і звіт evals/report.md.
 * Звіт генерується цим скриптом — руками його не правлять.
 */
import { execSync } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';

import { addUsage, ZERO_USAGE } from '../src/cost';
import { ollamaEmbedder } from '../src/rag/embed';
import { loadIndex } from '../src/rag/store';
import { askStudyAssistant, MAX_STEPS, TOKEN_BUDGET, type AssistantResult } from '../src/study/assistant';
import { baselineSearch } from '../src/study/baseline';
import { baselinePass, median, parseQueries, systemPass } from '../src/study/evals';
import { pickModel } from '../src/study/model';
import { citedIds } from '../src/study/schema';
import { REFUSE_BELOW } from '../src/study/tools';
import { loadLocalEnv } from '../scripts/env';

/** Пауза між запитами: Free tier Gemini має ліміт запитів на хвилину. */
const PAUSE_MS = 4000;
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i < 0 ? undefined : process.argv[i + 1];
}

async function main(): Promise<void> {
  loadLocalEnv();
  const all = parseQueries(readFileSync('evals/queries.jsonl', 'utf8'));
  const limit = Number(arg('--limit') ?? all.length);
  const queries = all.slice(0, limit);
  const embedder = ollamaEmbedder();
  const index = loadIndex('data/index.json', embedder);
  const picked = pickModel();
  const commit = execSync('git rev-parse --short HEAD').toString().trim();
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  mkdirSync('docs/traces', { recursive: true });
  const tracePath = `docs/traces/eval-${stamp}.jsonl`;

  const rows: { id: string; expected: string; got: string; pass: boolean; base: boolean; ms: number; steps: number; inTok: number; outTok: number }[] = [];
  let total = ZERO_USAGE;
  const latencies: number[] = [];

  for (const q of queries) {
    const hit = baselineSearch(index, q.query);
    const base = baselinePass(q, hit);
    const t0 = performance.now();
    let r: AssistantResult | null = null;
    let error: string | null = null;
    try {
      r = await askStudyAssistant(q.query, { model: picked.model, index, embedder, session: `eval-${stamp}-${q.id}` });
    } catch (e) {
      error = e instanceof Error ? e.message.slice(0, 300) : String(e);
    }
    const ms = Math.round(performance.now() - t0);
    const pass = r !== null && systemPass(q, r, index);
    const got = r === null ? 'error' : r.stop === 'done' ? r.output.kind : r.stop;
    if (r !== null) {
      total = addUsage(total, r.usage);
      latencies.push(ms);
    }
    rows.push({ id: q.id, expected: q.expected, got, pass, base, ms, steps: r?.steps ?? 0, inTok: r?.usage.inputTokens ?? 0, outTok: r?.usage.outputTokens ?? 0 });
    appendFileSync(
      tracePath,
      `${JSON.stringify({
        id: q.id,
        query: q.query,
        expected: q.expected,
        got,
        pass,
        baseline: { pass: base, chunk: hit?.chunkId ?? null },
        model: `${picked.provider}:${picked.id}`,
        commit,
        stop: r?.stop ?? 'error',
        steps: r?.steps ?? 0,
        usage: r?.usage ?? null,
        // Chat Completions-сумісний ендпоінт не завжди повідомляє кешовані токени: 0 тут = «не повідомлено».
        cachedReported: false,
        bestCosines: r?.bestCosines ?? [],
        cited: r !== null && r.stop === 'done' ? citedIds(r.output) : [],
        served: r?.served ?? [],
        latencyMs: ms,
        error,
        ts: new Date().toISOString(),
      })}\n`,
    );
    console.log(`${q.id} ${q.expected.padEnd(7)} → ${got.padEnd(12)} ${pass ? 'PASS' : 'FAIL'} · базовий ${base ? 'PASS' : 'FAIL'} · ${ms} мс${error ? ` · ${error}` : ''}`);
    await sleep(PAUSE_MS);
  }

  const count = (kind: string, f: (r: (typeof rows)[number]) => boolean): string =>
    `${rows.filter((r) => r.expected === kind && f(r)).length}/${rows.filter((r) => r.expected === kind).length}`;

  const report = `# Звіт evals

Згенеровано \`npm run evals\` · ${new Date().toISOString()} · коміт \`${commit}\` · модель \`${picked.provider}:${picked.id}\` · ембедер \`${embedder.id}\`
Траса: \`${tracePath}\` · ліміти: ${MAX_STEPS} ходів, ${TOKEN_BUDGET} токенів на питання · поріг відмови ${REFUSE_BELOW}

## Підсумок: система проти базового варіанта

| Метрика | Ціль | Система | Базовий варіант (підрядок) |
|---|---|---|---|
| Відповідь із цитатою з потрібного конспекту | ≥ 8/10 | ${count('answer', (r) => r.pass)} | ${count('answer', (r) => r.base)} |
| Правильна відмова | 3/3 | ${count('refusal', (r) => r.pass)} | ${count('refusal', (r) => r.base)} |
| Валідний тест із джерелом | 2/2 | ${count('quiz', (r) => r.pass)} | ${count('quiz', (r) => r.base)} (не вміє) |
| Усього | — | ${rows.filter((r) => r.pass).length}/${rows.length} | ${rows.filter((r) => r.base).length}/${rows.length} |

Медіана затримки системи: ${Math.round(median(latencies))} мс · токени разом: вхідні ${total.inputTokens}, вихідні ${total.outputTokens}, кешовані — не повідомлено.

## По запитах

| id | очікувано | отримано | система | базовий | ходів | токени вх/вих | мс |
|---|---|---|---|---|---|---|---|
${rows.map((r) => `| ${r.id} | ${r.expected} | ${r.got} | ${r.pass ? 'PASS' : 'FAIL'} | ${r.base ? 'PASS' : 'FAIL'} | ${r.steps} | ${r.inTok}/${r.outTok} | ${r.ms} |`).join('\n')}
`;
  writeFileSync('evals/report.md', report);
  console.log(`\nЗвіт: evals/report.md · траса: ${tracePath}`);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});

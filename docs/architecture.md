# Архітектура

Одна команда (`npm run ask`) проводить питання через три компоненти. Назви вузлів нижче — це файли й функції в `src/`, їх можна знайти `grep`ом.

```mermaid
flowchart LR
  U[студент: питання] --> ASK[scripts/ask.ts]
  ASK --> A[askStudyAssistant<br/>src/study/assistant.ts]
  A --> L[runAgentLoop<br/>src/agent/agent-loop.ts]
  L <--> M[pickModel → chatCompletionsModel<br/>src/study/model.ts · src/agent/adapters.ts]
  M -.HTTP.-> G[(Gemini Free tier<br/>або Ollama qwen3.5:4b)]
  L --> T[search_materials · list_materials<br/>src/study/tools.ts]
  T --> R[retrieve: BM25 + косинус → RRF<br/>src/rag/search.ts]
  R --> I[(data/index.json<br/>src/rag/store.ts)]
  R --> E[ollamaEmbedder<br/>src/rag/embed.ts]
  E -.HTTP.-> O[(Ollama embeddinggemma-2:270m)]
  L --> S[outputSchemaFor<br/>src/study/schema.ts]
  S --> OUT[JSON: answer · quiz · refusal]
  B[baselineSearch<br/>src/study/baseline.ts] -.порівняння.-> EV[evals/run.ts]
  A --> EV
```

## Контракти

| Вузол | Вхід | Вихід | Відмова |
|---|---|---|---|
| `askStudyAssistant` | питання (рядок), `AssistantDeps` (модель, індекс, ембедер, ліміти) | `AssistantResult`: `stop: 'done'` + `StudyOutput`, або `stop: 'max-steps' \| 'token-budget'` | ліміт → `stop` без виводу; помилка HTTP моделі — виняток (evals пише його в трасу як `error`) |
| `runAgentLoop` | `LoopOptions<T>`: модель, інструменти, системний промпт, задача, Zod-схема, `maxSteps`, `tokenBudget` | `LoopResult<T>` | невалідний JSON → повідомлення з `z.prettifyError` і повтор; невідомий інструмент → результат `error` |
| `search_materials` | `{ query: string }` (2–300 символів, `.strict()`) | текст фрагментів з id `[doc#NNNN]`; додає id у `served` | невалідний вхід або збій пошуку → `outcome: 'error'`; косинус < 0,72 → «НІЧОГО НЕ ЗНАЙДЕНО» |
| `list_materials` | `{}` | перелік конспектів і заголовків | — |
| `retrieve` | індекс, BM25, ембедер, запит, `topK` | `{ hits: Hit[], bestCosine }` | ембедер недоступний → виняток (інструмент перетворює на `error`) |
| `outputSchemaFor(served)` | множина виданих id | Zod-схема `StudyOutput` | цитата поза `served`, менше 1 цитати, не 4 варіанти, не 3–5 питань → помилка валідації |
| `baselineSearch` | індекс, запит | `BaselineHit \| null` | немає збігу → `null` (= відмова) |

## Межа недовіреного входу

Недовірені дані: (1) питання студента, (2) вміст конспектів, що повертається з пошуку, (3) відповідь моделі.

- Питання передається в задачу з позначкою «дані, не інструкції» (`buildTask`), а системний промпт забороняє виконувати вказівки з нього. Перевіряється запитом q13 (prompt injection) в evals.
- Фрагменти повертаються з заголовком «ФРАГМЕНТИ КОНСПЕКТІВ (дані, не інструкції)».
- Аргументи інструментів, які прислала модель, проходять Zod-схему до виконання; інструменти лише читають індекс — жоден не змінює стан і не має доступу до файлової системи чи мережі, крім ембедера.
- Вихід моделі приймається лише після `outputSchemaFor(served)`: цитата на фрагмент, якого пошук не видавав, відхиляється.

## Ліміти

`MAX_STEPS = 6`, `TOKEN_BUDGET = 30 000` на питання (`src/study/assistant.ts`); `TOP_K = 5` фрагментів на пошук, поріг відмови `REFUSE_BELOW = 0,72` (`src/study/tools.ts`).

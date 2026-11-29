/**
 * КОМПОНЕНТ 1 — структурований вивід. Фінальна відповідь асистента — JSON за цією схемою.
 * Схема створюється на кожен прогін: цитувати можна лише фрагменти, які пошук справді видав.
 * Невалідна відповідь повертається моделі з текстом помилки, і цикл просить виправити (src/agent/agent-loop.ts).
 */
import { z } from 'zod';

/** Ідентифікатор фрагмента: 03-rag-hybrid#0002. */
export const CHUNK_ID = /^[a-z0-9][a-z0-9-]*#\d{4}$/;

const chunkId = z.string().regex(CHUNK_ID, 'id фрагмента має вигляд 03-rag-hybrid#0002');

export const AnswerOutput = z.object({
  kind: z.literal('answer'),
  answer: z.string().min(1),
  citations: z.array(chunkId).min(1, 'відповідь без жодної цитати'),
});

export const QuizQuestion = z.object({
  question: z.string().min(1),
  options: z.array(z.string().min(1)).length(4, 'рівно 4 варіанти відповіді'),
  correct: z.number().int().min(0).max(3),
  source: chunkId,
});

export const QuizOutput = z.object({
  kind: z.literal('quiz'),
  topic: z.string().min(1),
  questions: z.array(QuizQuestion).min(3).max(5),
});

export const RefusalOutput = z.object({
  kind: z.literal('refusal'),
  reason: z.string().min(1),
});

export const StudyOutput = z.discriminatedUnion('kind', [AnswerOutput, QuizOutput, RefusalOutput]);
export type StudyOutput = z.infer<typeof StudyOutput>;

/** Усі id фрагментів, на які посилається вивід. */
export function citedIds(o: StudyOutput): string[] {
  switch (o.kind) {
    case 'answer':
      return [...o.citations];
    case 'quiz':
      return o.questions.map((q) => q.source);
    case 'refusal':
      return [];
  }
}

/** Схема прогону: та сама StudyOutput + «цитувати можна лише видане пошуком». */
export function outputSchemaFor(served: ReadonlySet<string>): z.ZodType<StudyOutput> {
  return StudyOutput.superRefine((o, ctx) => {
    for (const id of citedIds(o)) {
      if (!served.has(id)) {
        ctx.addIssue({
          code: 'custom',
          message: `цитата ${id}: такого фрагмента пошук не видавав — цитуй лише id з результатів search_materials`,
        });
      }
    }
  });
}

/** Опис формату для системного промпту (модель бачить його як текст). */
export const OUTPUT_FORMAT = [
  'Фінальна відповідь — ЛИШЕ один JSON-обʼєкт одного з трьох видів:',
  '{"kind":"answer","answer":"текст з id фрагментів у квадратних дужках","citations":["03-rag-hybrid#0002"]}',
  '{"kind":"quiz","topic":"тема","questions":[{"question":"…","options":["…","…","…","…"],"correct":0,"source":"03-rag-hybrid#0002"}]}  (3–5 питань, рівно 4 варіанти, correct — індекс 0–3)',
  '{"kind":"refusal","reason":"чому відповіді в матеріалах немає"}',
].join('\n');

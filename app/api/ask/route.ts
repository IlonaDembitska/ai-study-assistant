import { NextResponse } from 'next/server';

import { citedIds } from '../../../src/study/schema';
import { allow, askLive, MAX_QUESTION_CHARS } from '../../../src/web/live';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(req: Request): Promise<NextResponse> {
  let question = '';
  try {
    const body = (await req.json()) as { question?: unknown };
    question = typeof body.question === 'string' ? body.question.trim() : '';
  } catch {
    return NextResponse.json({ error: 'некоректний запит' }, { status: 400 });
  }
  if (question.length < 2 || question.length > MAX_QUESTION_CHARS) {
    return NextResponse.json({ error: `питання: від 2 до ${MAX_QUESTION_CHARS} символів` }, { status: 400 });
  }
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  const gate = allow(ip);
  if (gate !== 'ok') {
    return NextResponse.json(
      { error: gate === 'ip' ? 'забагато запитів, зачекайте кілька хвилин' : 'денний ліміт демо вичерпано' },
      { status: 429 },
    );
  }
  try {
    const r = await askLive(question);
    if (r.stop !== 'done') {
      return NextResponse.json({ stop: r.stop, steps: r.steps, usage: r.usage, bestCosines: r.bestCosines });
    }
    return NextResponse.json({
      stop: 'done',
      output: r.output,
      steps: r.steps,
      usage: r.usage,
      bestCosines: r.bestCosines,
      cited: [...new Set(citedIds(r.output))],
    });
  } catch (e) {
    console.error('live ask failed', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'демо тимчасово недоступне' }, { status: 502 });
  }
}

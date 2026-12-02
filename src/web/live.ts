/**
 * Живе демо: обгортка над askStudyAssistant для веб-запитів із захисними обмеженнями.
 * Конфігурація ДЕМО відрізняється від виміряної в записці: модель Gemini, ембедінги Gemini, інший поріг.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { geminiEmbedder } from '../rag/embed-gemini';
import type { IndexFile } from '../rag/store';
import { askStudyAssistant, type AssistantResult } from '../study/assistant';
import { pickModel } from '../study/model';

/** Не відкалібровано: Gemini-косинуси мають інший розподіл, ніж embeddinggemma (там 0,72). */
export const LIVE_REFUSE_BELOW = 0.6;
export const MAX_QUESTION_CHARS = 300;
const WINDOW_MS = 10 * 60 * 1000;
const PER_IP = 8;
const DAILY_CAP = 150;

const hits = new Map<string, number[]>();
let day = '';
let dayCount = 0;

/** Найкраща спроба в межах одного інстансу сервера (на Vercel інстансів може бути кілька). */
export function allow(ip: string, now = Date.now()): 'ok' | 'ip' | 'daily' {
  const today = new Date(now).toISOString().slice(0, 10);
  if (today !== day) {
    day = today;
    dayCount = 0;
  }
  if (dayCount >= DAILY_CAP) return 'daily';
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= PER_IP) return 'ip';
  recent.push(now);
  hits.set(ip, recent);
  dayCount += 1;
  return 'ok';
}

let cached: IndexFile | undefined;
function loadGeminiIndex(): IndexFile {
  if (cached === undefined) {
    cached = JSON.parse(readFileSync(join(process.cwd(), 'data', 'index.gemini.json'), 'utf8')) as IndexFile;
  }
  return cached;
}

export async function askLive(question: string): Promise<AssistantResult> {
  const apiKey = process.env.GEMINI_API_KEY?.trim() ?? '';
  if (apiKey === '') throw new Error('сервер не налаштований: немає GEMINI_API_KEY');
  const picked = pickModel({ ...process.env, STUDY_PROVIDER: 'gemini' });
  return askStudyAssistant(question, {
    model: picked.model,
    index: loadGeminiIndex(),
    embedder: geminiEmbedder({ apiKey }),
    refuseBelow: LIVE_REFUSE_BELOW,
  });
}

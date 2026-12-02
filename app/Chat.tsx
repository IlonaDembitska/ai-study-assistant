'use client';

import { useState } from 'react';

type Output =
  | { kind: 'answer'; answer: string; citations: string[] }
  | { kind: 'refusal'; reason: string }
  | { kind: 'quiz'; topic: string; questions: { question: string; options: string[]; correct: number; source: string }[] };

interface ApiResult {
  error?: string;
  stop?: string;
  steps?: number;
  usage?: { inputTokens: number; outputTokens: number };
  bestCosines?: number[];
  output?: Output;
  cited?: string[];
}

const EXAMPLES = [
  'Які два запобіжники зупиняють агентний цикл?',
  'Як приготувати борщ?',
  'Склади тест з 3 питань про агентний цикл',
];

export default function Chat() {
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ApiResult | null>(null);

  async function send(text: string) {
    if (busy || text.trim().length < 2) return;
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch('/api/ask', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ question: text }),
      });
      setResult((await res.json()) as ApiResult);
    } catch {
      setResult({ error: 'немає зв’язку з сервером' });
    } finally {
      setBusy(false);
    }
  }

  const o = result?.output;
  return (
    <div className="chat">
      <div className="chat-row">
        <input
          value={question}
          maxLength={300}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void send(question);
          }}
          placeholder="Запитайте про конспекти: агентний цикл, RAG, evals…"
        />
        <button type="button" className="btn primary" onClick={() => void send(question)} disabled={busy}>
          {busy ? 'Думаю…' : 'Запитати'}
        </button>
      </div>
      <div className="chips">
        {EXAMPLES.map((ex) => (
          <button
            key={ex}
            type="button"
            className="chip"
            onClick={() => {
              setQuestion(ex);
              void send(ex);
            }}
          >
            {ex}
          </button>
        ))}
      </div>

      {result?.error !== undefined && <p className="err">{result.error}</p>}
      {result?.stop !== undefined && result.stop !== 'done' && (
        <p className="err">Цикл зупинено за лімітом ({result.stop}), відповіді немає.</p>
      )}

      {o?.kind === 'answer' && (
        <div className="reply">
          <p className="label ok">Відповідь із цитатами</p>
          <p>{o.answer}</p>
        </div>
      )}
      {o?.kind === 'refusal' && (
        <div className="reply">
          <p className="label refuse">Відмова</p>
          <p>{o.reason}</p>
        </div>
      )}
      {o?.kind === 'quiz' && (
        <div className="reply">
          <p className="label quiz">Тест: {o.topic}</p>
          {o.questions.map((q, i) => (
            <div key={q.question} className="quiz-q">
              <b>
                {i + 1}. {q.question}
              </b>
              {q.options.map((opt, j) => (
                <span key={opt} className={j === q.correct ? 'right' : undefined}>
                  {j === q.correct ? '✔ ' : '· '}
                  {opt}
                </span>
              ))}
              <small>джерело: {q.source}</small>
            </div>
          ))}
        </div>
      )}

      {result !== null && result.error === undefined && (
        <p className="meta">
          Як вирішено: ходів {result.steps ?? 0}
          {result.usage !== undefined && `, токени вх ${result.usage.inputTokens} / вих ${result.usage.outputTokens}`}
          {result.bestCosines !== undefined &&
            result.bestCosines.length > 0 &&
            `, найкраща схожість по пошуках: ${result.bestCosines.map((c) => c.toFixed(3)).join('; ')}`}
          {result.cited !== undefined && result.cited.length > 0 && `. Джерела: ${result.cited.join(', ')}`}
        </p>
      )}
    </div>
  );
}

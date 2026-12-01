import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'AI Study Assistant — агент для аналізу навчальних матеріалів',
  description: 'Курсова робота: агент, що відповідає за конспектами з цитатою, відмовляє без підстав і складає тести.',
};

const REPO = 'https://github.com/IlonaDembitska/ai-study-assistant';

const results = [
  { metric: 'Відповідь із цитатою з потрібного конспекту', target: '≥ 8/10', system: '8/10', baseline: '10/10' },
  { metric: 'Правильна відмова', target: '3/3', system: '3/3', baseline: '2/3' },
  { metric: 'Валідний тест із джерелом', target: '2/2', system: '0/2', baseline: '0/2 (не вміє)' },
  { metric: 'Усього', target: '—', system: '11/15', baseline: '12/15' },
];

const cell = { padding: '0.5rem 0.75rem', borderBottom: '1px solid var(--border)', textAlign: 'left' as const };

export default function HomePage() {
  return (
    <main style={{ maxWidth: '52rem', margin: '0 auto', padding: '3rem 1.5rem', lineHeight: 1.55 }}>
      <p style={{ margin: 0, color: 'var(--muted)' }}>Курсова робота · «Агентна інженерія ПЗ» · IT STEP University</p>
      <h1 style={{ margin: '0.5rem 0 1rem', fontSize: 'clamp(1.75rem, 5vw, 2.75rem)', letterSpacing: '-0.02em' }}>
        AI Study Assistant
      </h1>
      <p style={{ margin: 0, fontSize: '1.15rem' }}>
        Агент для аналізу навчальних матеріалів. Відповідає на запитання студента лише за його конспектами,
        завжди вказує джерело, відмовляє, коли в матеріалах відповіді немає, і може скласти короткий тест.
      </p>

      <h2 style={{ marginTop: '2.5rem' }}>Як це працює</h2>
      <ul>
        <li>Гібридний пошук: BM25 і ембедінги, злиті методом RRF, з порогом відмови 0,72.</li>
        <li>Власний агентний цикл з лімітом 6 ходів і бюджетом 30 000 токенів на питання.</li>
        <li>Структурований вивід (відповідь, тест або відмова) з перевіркою цитат схемою Zod.</li>
      </ul>

      <h2 style={{ marginTop: '2.5rem' }}>Результати на 15 запитах</h2>
      <p style={{ color: 'var(--muted)' }}>
        Локальна модель qwen3.5:4b через Ollama. Джерело чисел: evals/report.md у репозиторії.
      </p>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ borderCollapse: 'collapse', width: '100%', background: 'var(--panel)' }}>
          <thead>
            <tr>
              <th style={cell}>Метрика</th>
              <th style={cell}>Ціль</th>
              <th style={cell}>Система</th>
              <th style={cell}>Базовий варіант</th>
            </tr>
          </thead>
          <tbody>
            {results.map((r) => (
              <tr key={r.metric}>
                <td style={cell}>{r.metric}</td>
                <td style={cell}>{r.target}</td>
                <td style={cell}>{r.system}</td>
                <td style={cell}>{r.baseline}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        Що не вдалося: тести склалися лише в 0 із 2 запитів (помилка сервера моделі й відповідь замість тесту), а на двох
        запитах вичерпано ліміт ходів. Перевагу над базовим варіантом система показала на відмовах: спробу
        prompt injection вона відхилила, базовий варіант ні.
      </p>

      <p style={{ marginTop: '2.5rem' }}>
        <a href={REPO} style={{ color: 'var(--accent)' }}>
          Код, записка, траси й журнал роботи з ШІ: {REPO}
        </a>
      </p>
      <p style={{ color: 'var(--muted)' }}>
        Агент запускається з командного рядка: npm run ask. На цій сторінці лише опис і виміряні результати, живого чату
        тут немає.
      </p>
    </main>
  );
}

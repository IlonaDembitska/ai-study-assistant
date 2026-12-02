/**
 * Побудова ДРУГОГО індексу для живого демо: ті самі конспекти й те саме нарізання, але вектори від Gemini.
 * Основний індекс (data/index.json, Ollama) НЕ змінюється — усі виміри записки зроблено на ньому.
 *   npm run index:gemini      (потрібен GEMINI_API_KEY у .env.local)
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { chunkDocument, normalize, RULE } from '../src/rag/chunk';
import { geminiEmbedder } from '../src/rag/embed-gemini';
import { round6, saveIndex, sha256, type IndexedChunk, type IndexFile } from '../src/rag/store';
import { loadLocalEnv } from './env';

const CORPUS = 'data/materials';
const OUT = 'data/index.gemini.json';
const NORMALIZATION = 'BOM прибрано, CRLF→LF, пробіли в кінці рядків прибрано';

async function main(): Promise<void> {
  loadLocalEnv();
  const apiKey = process.env.GEMINI_API_KEY?.trim() ?? '';
  if (apiKey === '') throw new Error('немає GEMINI_API_KEY у .env.local');
  const embedder = geminiEmbedder({ apiKey });
  const documents: IndexFile['documents'] = [];
  const chunks: IndexedChunk[] = [];

  const files = readdirSync(CORPUS).filter((f) => /\.(md|txt)$/i.test(f)).sort();
  for (const file of files) {
    const docId = file.replace(/\.(md|txt)$/i, '');
    const text = normalize(readFileSync(join(CORPUS, file), 'utf8'));
    const parts = chunkDocument(docId, text, RULE);
    const vectors = await embedder.embedDocuments(parts.map((p) => p.text));
    parts.forEach((part, i) => {
      const v = vectors[i];
      if (!v) throw new Error(`${part.id}: немає вектора`);
      chunks.push({ ...part, vector: v.map(round6) });
    });
    documents.push({ id: docId, path: join(CORPUS, file), chars: text.length, sha256: sha256(text) });
    console.log(`  ${docId}: ${parts.length} фрагм.`);
  }

  saveIndex(OUT, {
    version: 1,
    builtAt: new Date().toISOString(),
    embedder: embedder.id,
    dimensions: embedder.dimensions,
    rule: RULE,
    normalization: NORMALIZATION,
    documents,
    chunks,
  });
  console.log(`Готово: ${chunks.length} фрагментів → ${OUT} (${embedder.id})`);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});

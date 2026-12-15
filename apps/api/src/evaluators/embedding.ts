import { env } from '../config/env.js';
import type { EvaluatorHandler, SingleEvalOutcome } from './types.js';

function fnv1a(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Deterministic 256-dim word + character trigram feature vector for zero-key mock embeddings.
 */
function buildLocalFeatureVector(text: string, dims = 256): number[] {
  const vec = new Array<number>(dims).fill(0);
  const normalized = text
    .toLowerCase()
    .replace(/[^a-z0-9§._\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!normalized) return vec;

  const words = normalized.split(' ').filter((w) => w.length > 1);
  for (const word of words) {
    const h = fnv1a(`w:${word}`);
    const idx = h % dims;
    const sign = (h & 1) === 0 ? 1 : -1;
    vec[idx]! += sign * 2.0;

    // Character trigrams capture morphological / near-synonym overlap
    if (word.length >= 3) {
      for (let i = 0; i <= word.length - 3; i++) {
        const tri = word.slice(i, i + 3);
        const th = fnv1a(`g:${tri}`);
        vec[th % dims]! += ((th & 1) === 0 ? 1 : -1) * 0.65;
      }
    }
  }

  // Word bigrams for phrase similarity
  for (let i = 0; i < words.length - 1; i++) {
    const bi = `${words[i]}_${words[i + 1]}`;
    const bh = fnv1a(`b:${bi}`);
    vec[bh % dims]! += ((bh & 1) === 0 ? 1 : -1) * 1.25;
  }

  return vec;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    const av = a[i]!;
    const bv = b[i]!;
    dot += av * bv;
    normA += av * av;
    normB += bv * bv;
  }
  if (normA === 0 || normB === 0) return 0;
  const raw = dot / (Math.sqrt(normA) * Math.sqrt(normB));
  // Clamp to [0, 1] for quality scoring
  return Number(Math.max(0, Math.min(1, raw)).toFixed(4));
}

async function fetchOpenAIEmbedding(text: string): Promise<number[] | null> {
  if (!env.OPENAI_API_KEY || env.OPENAI_API_KEY.trim().length < 10) return null;
  try {
    const res = await fetch('https://api.openai.com/v1/embeddings', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: 'text-embedding-3-small',
        input: text.slice(0, 6000),
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { data?: Array<{ embedding?: number[] }> };
    return data.data?.[0]?.embedding ?? null;
  } catch {
    return null;
  }
}

export async function computeEmbeddingSimilarity(
  output: string,
  expectedOutput: string,
): Promise<{ similarity: number; usedMock: boolean; reasoning: string }> {
  if (!expectedOutput.trim()) {
    return {
      similarity: 1,
      usedMock: true,
      reasoning: 'No expectedOutput provided on test case; embedding similarity defaulted to 1.0.',
    };
  }

  const [liveA, liveB] = await Promise.all([
    fetchOpenAIEmbedding(output),
    fetchOpenAIEmbedding(expectedOutput),
  ]);

  if (liveA && liveB) {
    const sim = cosineSimilarity(liveA, liveB);
    return {
      similarity: sim,
      usedMock: false,
      reasoning: `OpenAI text-embedding-3-small cosine similarity = ${(sim * 100).toFixed(1)}%.`,
    };
  }

  const vecA = buildLocalFeatureVector(output);
  const vecB = buildLocalFeatureVector(expectedOutput);
  // Blend cosine similarity with Jaccard key-token overlap for robust mock semantics
  const rawCos = cosineSimilarity(vecA, vecB);
  const setA = new Set(output.toLowerCase().match(/[a-z0-9§]+/g) ?? []);
  const setB = new Set(expectedOutput.toLowerCase().match(/[a-z0-9§]+/g) ?? []);
  let intersect = 0;
  for (const w of setB) {
    if (setA.has(w)) intersect += 1;
  }
  const recall = setB.size > 0 ? intersect / setB.size : 0;
  const blended = Number(Math.min(1, rawCos * 0.65 + recall * 0.35).toFixed(4));

  return {
    similarity: blended,
    usedMock: true,
    reasoning: `Cosine vector similarity ${(blended * 100).toFixed(1)}% (mock embedder · ${intersect}/${setB.size} reference terms aligned).`,
  };
}

export const embeddingSimilarityEvaluator: EvaluatorHandler = async (
  ctx,
  config,
): Promise<SingleEvalOutcome> => {
  const reference =
    typeof config.expectedOutput === 'string' && config.expectedOutput.trim().length > 0
      ? config.expectedOutput
      : ctx.expectedOutput;

  const { similarity, reasoning } = await computeEmbeddingSimilarity(ctx.output, reference);
  return { score: similarity, reasoning };
};

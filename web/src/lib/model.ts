// The Kp forecaster's forward pass (engine/auroraodds/model.py), run on the server for each live update.

export type ModelJson = {
  features: string[];
  features_mean: number[];
  features_std: number[];
  heads: [number, number][];
  nets: number[][][][] | (number[][] | number[])[][];
  trained_through: string;
  trained_hours: number;
};

export const LEVELS = Array.from({ length: 28 }, (_, i) => i / 3);
const HALF = 1 / 6;
const sig = (x: number) => 0.5 * (1 + Math.tanh(0.5 * x));
const softplus = (x: number) => (x > 30 ? x : Math.log1p(Math.exp(x)));

function dense(x: number[], W: number[][], b: number[], relu: boolean) {
  const out = b.slice();
  for (let i = 0; i < x.length; i++) {
    const xi = x[i];
    if (xi === 0) continue;
    const row = W[i];
    for (let j = 0; j < out.length; j++) out[j] += xi * row[j];
  }
  return relu ? out.map((v) => (v > 0 ? v : 0)) : out;
}

/** Per net: [mu, s] for every head. */
export function params(m: ModelJson, x: (number | null)[]) {
  const z = x.map((v, i) => {
    const q = v == null || !Number.isFinite(v) ? 0 : (v - m.features_mean[i]) / m.features_std[i];
    return Number.isFinite(q) ? q : 0;
  });
  return (m.nets as unknown as [number[][], number[], number[][], number[], number[][], number[]][]).map(([W1, b1, W2, b2, W3, b3]) => {
    const out = dense(dense(dense(z, W1, b1, true), W2, b2, true), W3, b3, false);
    const heads: { mu: number; s: number }[] = [];
    for (let h = 0; h < out.length / 2; h++) heads.push({ mu: out[2 * h], s: softplus(out[2 * h + 1]) + 0.05 });
    return heads;
  });
}

/** Probability of each Kp value (28 thirds) for every head, averaged over the ensemble. */
export function distributions(m: ModelJson, x: (number | null)[]): number[][] {
  const ps = params(m, x);
  return m.heads.map((_, h) =>
    LEVELS.map((lv, i) => {
      const lo = i === 0 ? -Infinity : lv - HALF;
      const hi = i === LEVELS.length - 1 ? Infinity : lv + HALF;
      let acc = 0;
      for (const net of ps) {
        const { mu, s } = net[h];
        acc += (hi === Infinity ? 1 : sig((hi - mu) / s)) - (lo === -Infinity ? 0 : sig((lo - mu) / s));
      }
      return acc / ps.length;
    }),
  );
}

/** P(Kp >= k) from a distribution over thirds; k- counts (5 means 5- or more). */
export const probAtLeast = (dist: number[], k: number) => dist.reduce((a, p, i) => (LEVELS[i] >= k - 1 / 3 - 1e-6 ? a + p : a), 0);

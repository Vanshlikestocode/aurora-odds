// Parity with the Python engine: the same frozen live snapshot must give the same features, the same Kp
// distributions, and the same sun, moon, magnetic and visibility numbers.
//   node --experimental-strip-types src/lib/parity.test.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { moon, moonGlare, sunAltitude } from "./astro.ts";
import { lookup, mlt, type Grid } from "./geomag.ts";
import { FEATURES, featureRow, hourlyLive, knownKp, minuteFrame, type KpRow } from "./live.ts";
import { applyBlend, noaaWindowMax, type BlendJson } from "./blend.ts";
import { distributions, probAtLeast, type ModelJson } from "./model.ts";
import { hourlyOdds, pTrue, type Theta } from "./odds.ts";

const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const fx = read("./__fixtures__/parity.json");
const model: ModelJson = read("../../public/model.json");
const grid: Grid = read("../../public/geomag.json");
const theta: Theta = read("../../public/visibility.json").theta;
const bl: BlendJson = read("../../public/blend.json");

const close = (a: number, b: number, tol: number, what: string) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);

// features
const { hours, t } = hourlyLive(minuteFrame(fx.inputs.mag, fx.inputs.wind));
assert.equal(new Date(t).toISOString().slice(0, 19), fx.expected.issue.slice(0, 19), "issue hour");
const kp = knownKp((fx.inputs.kp as [string, number][]).map(([a, b]) => [a, b] as KpRow), fx.inputs.now * 1000);
const f = featureRow(hours, kp, t);
for (const k of FEATURES) {
  const e = fx.expected.features[k];
  if (e == null) assert.ok(!Number.isFinite(f[k]), `${k} should be missing, got ${f[k]}`);
  else close(f[k], e, 1e-6 * Math.max(1, Math.abs(e)), `feature ${k}`);
}

// model
const x = FEATURES.map((k) => (Number.isFinite(f[k]) ? f[k] : null));
const d = distributions(model, x);
d.forEach((row, h) => {
  close(row.reduce((a, b) => a + b, 0), 1, 1e-9, `head ${h} sums to 1`);
  row.forEach((p, i) => close(p, fx.expected.dists[h][i], 1e-5, `dist head ${h} level ${i}`));
});
assert.ok(probAtLeast(d[2], 7) <= probAtLeast(d[2], 5) + 1e-12, "monotone in threshold");

// NOAA blend
model.heads.forEach(([a, b], h) => {
  const v = noaaWindowMax(fx.inputs.kp_swpc, t, a, b);
  assert.equal(v, fx.expected.noaa[h], `NOAA window head ${h}`);
  applyBlend(bl, d[h], h, v).forEach((p, i) => close(p, fx.expected.blended[h][i], 1e-5, `blend head ${h} level ${i}`));
});

// almanac, magnetic coordinates, visibility
for (const c of fx.cases) {
  close(sunAltitude(c.u, c.lat, c.lon), c.sun, 1e-6, "sun altitude");
  const [alt, frac] = moon(c.u, c.lat, c.lon);
  close(alt, c.moon_alt, 1e-6, "moon altitude");
  close(frac, c.moon_frac, 1e-9, "moon phase");
  close(moonGlare(c.u, c.lat, c.lon), c.glare, 1e-9, "moon glare");
  const [ml, mo] = lookup(grid, c.lat, c.lon);
  close(ml, c.mlat, 1e-6, "mlat");
  close(Math.abs(((mo - c.mlon + 540) % 360) - 180), 0, 1e-6, "mlon");
  const tt = mlt(mo, c.u);
  close(Math.abs(((tt - c.mlt + 36) % 24) - 12), 0, 1e-6, "mlt");
  close(pTrue(theta, Math.abs(ml), c.kp, tt, c.glare), c.p_true, 1e-6, "p_true");
}

// the odds combine sensibly: overcast or daylight means zero
const base = { th: theta, grid, lat: 69.65, lon: 18.96, issue: t, dists: d };
const clear = hourlyOdds({ ...base, cloud: new Map(Array.from({ length: 12 }, (_, j) => [t + j * 3600_000, 0])) });
const overcast = hourlyOdds({ ...base, cloud: new Map(Array.from({ length: 12 }, (_, j) => [t + j * 3600_000, 100])) });
assert.ok(overcast.hours.every((h) => h.odds === 0), "overcast gives zero");
clear.hours.forEach((h) => { assert.ok(h.odds >= 0 && h.odds <= 1); close(h.odds, h.aurora * h.dark, 1e-12, "clear sky odds"); });

console.log(`parity ok: ${FEATURES.length} features, ${d.length} heads, ${fx.cases.length} almanac cases`);

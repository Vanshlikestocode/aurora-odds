// Magnetic coordinates: bilinear lookup in a precomputed AACGM-v2 grid (110 km, 2026), as in
// engine/auroraodds/visibility.py `lookup`, and magnetic local time from a dipole sub-solar reference.
import { subsolar } from "./astro.ts";

export type Grid = { step: number; lat0: number; lon0: number; nlat: number; nlon: number; mlat: number[]; mlon: number[] };

const RAD = Math.PI / 180;
const POLE: [number, number] = [80.8, -72.7]; // IGRF-14 geomagnetic north pole, 2025

export function dipoleMlon(lat: number, lon: number) {
  const la = lat * RAD, lo = lon * RAD, pa = POLE[0] * RAD, pb = POLE[1] * RAD;
  const y = Math.cos(la) * Math.sin(lo - pb);
  const x = Math.sin(pa) * Math.cos(la) * Math.cos(lo - pb) - Math.cos(pa) * Math.sin(la);
  return Math.atan2(y, x) / RAD;
}

export function lookup(g: Grid, lat: number, lon: number): [number, number] {
  const fi = Math.min(Math.max((lat - g.lat0) / g.step, 0), g.nlat - 1.000001);
  const fj = Math.min(Math.max((lon - g.lon0) / g.step, 0), g.nlon - 1.000001);
  const i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j;
  const at = (A: number[], ii: number, jj: number) => A[ii * g.nlon + jj];
  const bil = (f: (ii: number, jj: number) => number) =>
    f(i, j) * (1 - a) * (1 - b) + f(i + 1, j) * a * (1 - b) + f(i, j + 1) * (1 - a) * b + f(i + 1, j + 1) * a * b;
  const mlat = bil((ii, jj) => at(g.mlat, ii, jj));
  const s = bil((ii, jj) => Math.sin(at(g.mlon, ii, jj) * RAD));
  const c = bil((ii, jj) => Math.cos(at(g.mlon, ii, jj) * RAD));
  return [mlat, Math.atan2(s, c) / RAD];
}

/** Magnetic local time in hours (0 = magnetic midnight). */
export function mlt(mlon: number, unixS: number) {
  const [sl, so] = subsolar(unixS);
  return (((12 + (mlon - dipoleMlon(sl, so)) / 15) % 24) + 24) % 24;
}

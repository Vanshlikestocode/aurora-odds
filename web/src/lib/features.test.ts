// Checks for the interactive features: drive rings, compass, calendar file, edge lines, median Kp.
//   node --experimental-strip-types src/lib/features.test.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compass, destination, ringPoints } from "./drive.ts";
import { bestWindow, buildIcs } from "./ics.ts";
import { edgeLine, medianKp, viewLine } from "./lines.ts";
import { lookup, mlt, type Grid } from "./geomag.ts";
import { boundary, type Theta } from "./odds.ts";

const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const grid: Grid = read("../../public/geomag.json");
const theta: Theta = read("../../public/visibility.json").theta;

// 100 km due north is ~0.9 degrees of latitude; due east keeps the latitude (nearly)
const [la, lo] = destination(60, 10, 100, 0);
assert.ok(Math.abs(la - 60.899) < 0.01 && Math.abs(lo - 10) < 1e-9, `north ${la},${lo}`);
assert.ok(Math.abs(destination(0, 179.5, 111.2, 90)[1] + 179.5) < 0.01, "wraps the date line");
const ring = ringPoints(69.65, 18.96);
assert.equal(ring.length, 33);
assert.deepEqual([compass(0), compass(44), compass(90), compass(225), compass(359)], ["N", "NE", "E", "SW", "N"]);

// calendar
assert.deepEqual(bestWindow([0, 0.1, 0.3, 0.4, 0.25, 0.1, 0]), [2, 4]);
assert.deepEqual(bestWindow([0, 0, 0]), [0, 0]);
const ics = buildIcs({ start: Date.UTC(2026, 11, 4, 21), end: Date.UTC(2026, 11, 4, 23), title: "Aurora, 41%; Tromsø", description: "a,b", url: "https://x", uid: "u@x", now: 0 });
assert.ok(ics.includes("DTSTART:20261204T210000Z") && ics.includes("SUMMARY:Aurora\\, 41%\; Tromsø") && ics.endsWith("END:VCALENDAR\r\n"));

// edge lines sit where magnetic latitude meets the boundary, and move equatorward with Kp
const t = Date.UTC(2026, 11, 4, 22) / 1000;
for (const kp of [3, 7]) {
  const line = edgeLine(grid, theta, kp, t, 1).filter(([a]) => Number.isFinite(a));
  assert.ok(line.length > 150, `line has points at Kp ${kp}`);
  for (const [a, o] of line.filter((_, i) => i % 20 === 0)) {
    const [ml, mo] = lookup(grid, a, o);
    assert.ok(Math.abs(Math.abs(ml) - boundary(theta, kp, mlt(mo, t), 0)) < 0.3, `on the boundary at ${a},${o}`);
  }
}
const meanLat = (kp: number, th: Theta | null) => {
  const l = edgeLine(grid, th, kp, t, 1).filter(([a]) => Number.isFinite(a));
  return l.reduce((s, [a]) => s + a, 0) / l.length;
};
assert.ok(meanLat(7, theta) < meanLat(3, theta), "higher Kp, further south");
assert.ok(meanLat(5, null) > meanLat(5, theta), "the view line sits poleward of our edge");
assert.equal(viewLine(5), 56.25);
assert.ok(edgeLine(grid, theta, 5, t, -1).some(([a]) => a < 0), "southern hemisphere");

// median Kp
const d = Array(28).fill(0);
d[6] = 0.3; d[9] = 0.4; d[12] = 0.3;
assert.equal(medianKp(d), 3);

console.log("features ok");

// sightings: validation, privacy rounding, calibration
import { brier, calibrate, parseReport, type Report } from "./sightings.ts";
assert.deepEqual(parseReport({ lat: 69.6489, lon: 18.9551, seen: true }), { lat: 69.6, lon: 19, seen: true });
for (const bad of [null, "x", { lat: "69", lon: 1, seen: true }, { lat: 91, lon: 0, seen: false }, { lat: 1, lon: 1, seen: "yes" }, { lat: NaN, lon: 1, seen: true }])
  assert.equal(parseReport(bad), null, JSON.stringify(bad));
const rep = (odds: number, seen: boolean): Report => ({ t: 0, lat: 0, lon: 0, seen, odds, aurora: odds, dark: 1, clear: null });
const bins = calibrate([rep(0.05, false), rep(0.08, true), rep(0.95, true)]);
assert.deepEqual(bins.map((b) => b.n), [2, 1]);
assert.ok(Math.abs(bins[0].obs - 0.5) < 1e-12 && Math.abs(bins[0].pred - 0.065) < 1e-12);
assert.ok(Math.abs((brier([rep(0.2, false), rep(0.9, true)]) ?? 0) - (0.04 + 0.01) / 2) < 1e-12);
assert.equal(brier([]), null);
console.log("sightings ok");

// go/no-go
import { verdict } from "./verdict.ts";
import type { HourOdds } from "./odds.ts";
const hr = (odds: number, dark: number): HourOdds => ({ t: 0, aurora: odds, dark, clear: 1, glare: 0, mlt: 0, odds, kpNeeded: 3 });
assert.equal(verdict([hr(0, 0), hr(0, 0.2)]).verdict, "light");
assert.equal(verdict([hr(0.5, 1), hr(0.1, 1)]).verdict, "go");
assert.equal(verdict([hr(0.2, 1)]).verdict, "maybe");
assert.equal(verdict([hr(0.05, 1)]).verdict, "no");
assert.equal(verdict([hr(0.35, 1)]).best?.odds, 0.35);
console.log("verdict ok");

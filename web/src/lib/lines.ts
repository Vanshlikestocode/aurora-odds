// Where the aurora edge falls on the map: for each longitude, the latitude at which magnetic latitude crosses
// our 50% visibility boundary (it bends with magnetic local time) or the common Kp-map view line.
import { lookup, mlt, type Grid } from "./geomag.ts";
import { LEVELS } from "./model.ts";
import { boundary, type Theta } from "./odds.ts";

export const viewLine = (kp: number) => 66.5 - 2.05 * kp;

/** Points [lat, lon] along the edge for one hemisphere; [NaN, NaN] marks a gap. */
export function edgeLine(grid: Grid, th: Theta | null, kp: number, unixS: number, hemi: 1 | -1): [number, number][] {
  const out: [number, number][] = [];
  for (let lon = -180; lon <= 180; lon += 2) {
    const target = (lat: number) => {
      const [ml, mo] = lookup(grid, lat, lon);
      return Math.abs(ml) - (th ? boundary(th, kp, mlt(mo, unixS), 0) : viewLine(kp));
    };
    let prevLat = hemi * 88, prev = target(prevLat), hit: number | null = null;
    for (let a = 87.5; a >= 15; a -= 0.5) {
      const lat = hemi * a, f = target(lat);
      if (prev >= 0 && f < 0) { hit = prevLat + ((lat - prevLat) * prev) / (prev - f); break; }
      prevLat = lat; prev = f;
    }
    out.push(hit == null ? [NaN, NaN] : [hit, lon]);
  }
  return out;
}

/** The Kp value with even odds of being exceeded in a 28-third distribution. */
export function medianKp(dist: number[]) {
  let acc = 0;
  for (let i = 0; i < dist.length; i++) if ((acc += dist[i]) >= 0.5) return LEVELS[i];
  return 9;
}

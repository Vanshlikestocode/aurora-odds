// Sun and moon positions: a port of engine/auroraodds/astro.py (low-precision almanac formulas, SunCalc/Meeus).
// Kept numerically identical by the parity test.

const RAD = Math.PI / 180;
const E = RAD * 23.4397;
const J2000_UNIX = 946728000;

export const days = (unixS: number) => (unixS - J2000_UNIX) / 86400;

export function radecSun(d: number): [number, number] {
  const M = RAD * (357.5291 + 0.98560028 * d);
  const C = RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
  const L = M + C + RAD * 102.9372 + Math.PI;
  return [Math.atan2(Math.sin(L) * Math.cos(E), Math.cos(L)), Math.asin(Math.sin(E) * Math.sin(L))];
}

function radecMoon(d: number): [number, number, number] {
  const L = RAD * (218.316 + 13.176396 * d);
  const M = RAD * (134.963 + 13.064993 * d);
  const F = RAD * (93.272 + 13.22935 * d);
  const lon = L + RAD * 6.289 * Math.sin(M);
  const b = RAD * 5.128 * Math.sin(F);
  const dist = 385001 - 20905 * Math.cos(M);
  const ra = Math.atan2(Math.sin(lon) * Math.cos(E) - Math.tan(b) * Math.sin(E), Math.cos(lon));
  const dec = Math.asin(Math.sin(b) * Math.cos(E) + Math.cos(b) * Math.sin(E) * Math.sin(lon));
  return [ra, dec, dist];
}

function altitude(d: number, lat: number, lon: number, ra: number, dec: number) {
  const phi = RAD * lat;
  const H = RAD * (280.16 + 360.9856235 * d) + RAD * lon - ra;
  return Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H)) / RAD;
}

export function sunAltitude(unixS: number, lat: number, lon: number) {
  const d = days(unixS);
  const [ra, dec] = radecSun(d);
  return altitude(d, lat, lon, ra, dec);
}

/** Moon altitude (deg) and illuminated fraction (0-1). */
export function moon(unixS: number, lat: number, lon: number): [number, number] {
  const d = days(unixS);
  const [ra, dec, dist] = radecMoon(d);
  const [sra, sdec] = radecSun(d);
  const phi = Math.acos(Math.min(1, Math.max(-1, Math.sin(sdec) * Math.sin(dec) + Math.cos(sdec) * Math.cos(dec) * Math.cos(sra - ra))));
  const inc = Math.atan2(149598000 * Math.sin(phi), dist - 149598000 * Math.cos(phi));
  return [altitude(d, lat, lon, ra, dec), (1 + Math.cos(inc)) / 2];
}

/** Moonlight on the sky: illuminated fraction while the moon is up, scaled by its height (0-1). */
export function moonGlare(unixS: number, lat: number, lon: number) {
  const [alt, frac] = moon(unixS, lat, lon);
  return frac * Math.min(1, Math.max(0, Math.sin(RAD * alt) / Math.sin(RAD * 30)));
}

/** 0 in daylight and civil twilight, 1 at astronomical night (sun 18 deg below the horizon). */
export const darkness = (sunAlt: number) => Math.min(1, Math.max(0, (-sunAlt - 6) / 12));

/** Sub-solar point (lat, lon) in degrees: where the sun is overhead. */
export function subsolar(unixS: number): [number, number] {
  const d = days(unixS);
  const [ra, dec] = radecSun(d);
  const gmst = RAD * (280.16 + 360.9856235 * d);
  return [dec / RAD, ((((ra - gmst) / RAD + 540) % 360) + 360) % 360 - 180];
}

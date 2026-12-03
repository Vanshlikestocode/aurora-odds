"""Sun and moon positions (low-precision almanac formulas, ~0.1-0.5 deg, after V. Agafonkin's SunCalc / Meeus)
and magnetic latitude. Mirrored in web/src/lib/astro.ts; the parity test keeps them identical.
"""

from __future__ import annotations

import numpy as np

RAD = np.pi / 180
E = RAD * 23.4397  # obliquity of the ecliptic
J2000_UNIX = 946728000.0  # 2000-01-01 12:00 UTC


def days(unix_s):
    return (np.asarray(unix_s, float) - J2000_UNIX) / 86400.0


def _radec_sun(d):
    M = RAD * (357.5291 + 0.98560028 * d)
    C = RAD * (1.9148 * np.sin(M) + 0.02 * np.sin(2 * M) + 0.0003 * np.sin(3 * M))
    L = M + C + RAD * 102.9372 + np.pi
    dec = np.arcsin(np.sin(E) * np.sin(L))
    ra = np.arctan2(np.sin(L) * np.cos(E), np.cos(L))
    return ra, dec


def _radec_moon(d):
    L = RAD * (218.316 + 13.176396 * d)
    M = RAD * (134.963 + 13.064993 * d)
    F = RAD * (93.272 + 13.229350 * d)
    lon = L + RAD * 6.289 * np.sin(M)
    b = RAD * 5.128 * np.sin(F)
    dist = 385001 - 20905 * np.cos(M)
    ra = np.arctan2(np.sin(lon) * np.cos(E) - np.tan(b) * np.sin(E), np.cos(lon))
    dec = np.arcsin(np.sin(b) * np.cos(E) + np.cos(b) * np.sin(E) * np.sin(lon))
    return ra, dec, dist


def _altitude(d, lat, lon, ra, dec):
    phi = RAD * np.asarray(lat, float)
    H = RAD * (280.16 + 360.9856235 * d) + RAD * np.asarray(lon, float) - ra
    return np.arcsin(np.sin(phi) * np.sin(dec) + np.cos(phi) * np.cos(dec) * np.cos(H)) / RAD


def sun_altitude(unix_s, lat, lon):
    d = days(unix_s)
    return _altitude(d, lat, lon, *_radec_sun(d))


def moon(unix_s, lat, lon):
    """(altitude in degrees, illuminated fraction 0-1)."""
    d = days(unix_s)
    ra, dec, dist = _radec_moon(d)
    sra, sdec = _radec_sun(d)
    phi = np.arccos(np.clip(np.sin(sdec) * np.sin(dec) + np.cos(sdec) * np.cos(dec) * np.cos(sra - ra), -1, 1))
    inc = np.arctan2(149598000 * np.sin(phi), dist - 149598000 * np.cos(phi))
    return _altitude(d, lat, lon, ra, dec), (1 + np.cos(inc)) / 2


def moon_glare(unix_s, lat, lon):
    """Moonlight on the sky: illuminated fraction while the moon is up, scaled by how high it is (0-1)."""
    alt, frac = moon(unix_s, lat, lon)
    return frac * np.clip(np.sin(RAD * np.asarray(alt)) / np.sin(RAD * 30), 0, 1)


def darkness(sun_alt):
    """0 in daylight/civil twilight, ramps to 1 at astronomical night (-18 deg); faint aurora needs a dark sky."""
    return np.clip((-np.asarray(sun_alt, float) - 6) / 12, 0, 1)

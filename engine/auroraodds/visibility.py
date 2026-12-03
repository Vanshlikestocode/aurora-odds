"""From "how disturbed is the field" to "can I see it from here": a visibility model learned from Aurorasaurus
citizen reports (CC0, 2014-2025).

Each report says whether the observer saw the aurora. Observers who did not see it say whether the sky was
clear. Keeping every positive report and only the clear-sky negatives estimates P(see | sky clear enough),
which the live forecast multiplies by the chance of a clear sky. Inputs: magnetic latitude (AACGM, 110 km),
Kp, magnetic local time, darkness and moonlight. A logistic model with a few interactions, fitted on reports
before 2024 and tested on 2024-2025 (the May and October 2024 superstorms).

  PYTHONPATH=engine .venv/bin/python -m auroraodds.visibility grid     # web/public/geomag.json
  PYTHONPATH=engine .venv/bin/python -m auroraodds.visibility export   # web/public/visibility.json
"""

from __future__ import annotations

import json
import sys
from datetime import datetime

import numpy as np
import pandas as pd
from scipy.optimize import minimize

from . import astro
from .data import load_kp
from .fetch import DATA

RAD = np.pi / 180
ROOT = DATA.parent
DIPOLE_POLE = (80.8, -72.7)  # IGRF-14 geomagnetic north pole, 2025


def dipole_mlon(lat, lon, pole=DIPOLE_POLE):
    la, lo, pa, pb = lat * RAD, lon * RAD, pole[0] * RAD, pole[1] * RAD
    y = np.cos(la) * np.sin(lo - pb)
    x = np.sin(pa) * np.cos(la) * np.cos(lo - pb) - np.cos(pa) * np.sin(la)
    return np.arctan2(y, x) / RAD


def dipole_mlat(lat, lon, pole=DIPOLE_POLE):
    a, b = pole
    return np.arcsin(np.sin(lat * RAD) * np.sin(a * RAD) + np.cos(lat * RAD) * np.cos(a * RAD) * np.cos((lon - b) * RAD)) / RAD


def subsolar(unix_s):
    d = astro.days(unix_s)
    ra, dec = astro._radec_sun(d)
    gmst = RAD * (280.16 + 360.9856235 * d)
    return dec / RAD, ((ra - gmst) / RAD + 540) % 360 - 180


def mlt(mlon, unix_s):
    """Magnetic local time from AACGM longitude; the subsolar reference uses the dipole (error ~0.05 h)."""
    ss_lat, ss_lon = subsolar(unix_s)
    return (12 + (np.asarray(mlon) - dipole_mlon(ss_lat, ss_lon)) / 15) % 24


def aacgm(lat, lon, when: datetime):
    import aacgmv2  # build-time only; the web uses the precomputed grid

    mlat, mlon, _ = aacgmv2.convert_latlon_arr(np.atleast_1d(lat), np.atleast_1d(lon), 110.0, when, method_code="G2A")
    bad = np.isnan(mlat)
    mlat[bad] = dipole_mlat(np.atleast_1d(lat)[bad], np.atleast_1d(lon)[bad])
    mlon[bad] = dipole_mlon(np.atleast_1d(lat)[bad], np.atleast_1d(lon)[bad])
    return mlat, mlon


def grid(step: float = 2.0, when: datetime = datetime(2026, 6, 1)) -> dict:
    lats = np.arange(-90, 90 + step / 2, step)
    lons = np.arange(-180, 180 + step / 2, step)
    LA, LO = np.meshgrid(lats, lons, indexing="ij")
    mlat, mlon = aacgm(LA.ravel(), LO.ravel(), when)
    return {"step": step, "lat0": -90, "lon0": -180, "nlat": len(lats), "nlon": len(lons), "epoch": when.isoformat()[:10],
            "mlat": np.round(mlat, 2).tolist(), "mlon": np.round(mlon, 2).tolist()}


def lookup(g: dict, lat, lon):
    """Bilinear interpolation in the grid (mlon interpolated on the unit circle). Mirrors web/src/lib/geomag.ts."""
    lat, lon = np.asarray(lat, float), np.asarray(lon, float)
    fi = np.clip((lat - g["lat0"]) / g["step"], 0, g["nlat"] - 1.000001)
    fj = np.clip((lon - g["lon0"]) / g["step"], 0, g["nlon"] - 1.000001)
    i, j = fi.astype(int), fj.astype(int)
    a, b = fi - i, fj - j
    ML = np.asarray(g["mlat"]).reshape(g["nlat"], g["nlon"])
    MO = np.asarray(g["mlon"]).reshape(g["nlat"], g["nlon"]) * RAD

    def bil(A):
        return (A[i, j] * (1 - a) * (1 - b) + A[i + 1, j] * a * (1 - b) + A[i, j + 1] * (1 - a) * b + A[i + 1, j + 1] * a * b)

    return bil(ML), np.arctan2(bil(np.sin(MO)), bil(np.cos(MO))) / RAD


# ---- the visibility model ---------------------------------------------------------------------------------

# Parameters: boundary m50 = c0 - c1*Kp - c2*Kp^2 + c_moon*glare - c_mlt*cos(MLT); width w = w0 + w1*Kp;
# P_true = sigmoid((|mlat| - m50) / w): the chance a clear, fully dark sky shows aurora.
# Reports: P(report says seen) = eps + (1 - eps) * P_true, where eps is the share of "seen" reports made where
# aurora cannot be seen (wrong times, other lights). The forecast uses P_true only.
PARAMS = ["c0", "c1", "c2", "c_moon", "c_mlt", "w0", "w1", "eps"]
START = np.array([66.5, 2.05, 0.0, 2.0, 2.0, 2.0, 0.1, 0.2])


def boundary(theta, kp, mlt_h=0.0, glare=0.0):
    c0, c1, c2, cm, ct = theta[:5]
    kp = np.asarray(kp, float)
    return c0 - c1 * kp - c2 * kp**2 + cm * np.asarray(glare) - ct * np.cos(2 * np.pi * np.asarray(mlt_h) / 24)


def p_true(theta, m, kp, mlt_h, glare):
    w = np.clip(theta[5] + theta[6] * np.asarray(kp, float), 0.3, None)
    z = (np.asarray(m, float) - boundary(theta, kp, mlt_h, glare)) / w
    return 0.5 * (1 + np.tanh(0.5 * z))


def p_report(theta, p):
    return theta[7] + (1 - theta[7]) * p


def fit_boundary(r: pd.DataFrame) -> np.ndarray:
    y = r.seen.values

    def nll(th):
        p = np.clip(p_report(th, p_true(th, r.m.values, r.kp.values, r.mlt.values, r.glare.values)), 1e-6, 1 - 1e-6)
        return -np.mean(y * np.log(p) + (1 - y) * np.log(1 - p))

    bounds = [(40, 80), (0, 5), (-0.3, 0.3), (0, 10), (0, 8), (0.3, 8), (-0.3, 1), (0, 0.6)]  # moonlight and the dayside cannot help
    return minimize(nll, START, method="L-BFGS-B", bounds=bounds).x


def rule_of_thumb(m, kp):
    """The common Kp map rule: aurora reaches magnetic latitude 66.5 - 2.05 Kp (equatorward edge)."""
    return (np.asarray(m) >= 66.5 - 2.05 * np.asarray(kp)).astype(float)


def sightings() -> pd.DataFrame:
    cache = DATA / "sightings" / "reports.pkl"
    if cache.exists():
        return pd.read_pickle(cache)
    d = pd.read_csv(DATA / "sightings" / "aurorasaurus_web_2014_2025_cleaned.csv")
    d = d[d.see_aurora | (d.sky_id == "clea")].copy()  # positives, and negatives under a clear sky
    t0 = pd.to_datetime(d.time_start, utc=True, format="ISO8601")
    t1 = pd.to_datetime(d.time_end, utc=True, format="ISO8601").fillna(t0)
    d["t"] = t0 + (t1 - t0).clip(upper=pd.Timedelta(hours=2)) / 2
    mlat = np.full(len(d), np.nan)
    mlon = np.full(len(d), np.nan)
    for day, g in d.groupby(d.t.dt.date):
        pos = d.index.get_indexer(g.index)
        mlat[pos], mlon[pos] = aacgm(g.st_y.values, g.st_x.values, datetime(day.year, day.month, day.day))
    u = d.t.astype("int64").values / 1e9
    kp = load_kp()
    out = pd.DataFrame({
        "t": pd.DatetimeIndex(d.t), "lat": d.st_y.values, "lon": d.st_x.values, "m": np.abs(mlat), "mlt": mlt(mlon, u),
        "dark": astro.darkness(astro.sun_altitude(u, d.st_y.values, d.st_x.values)),
        "glare": astro.moon_glare(u, d.st_y.values, d.st_x.values),
        "kp": kp.reindex(pd.DatetimeIndex(d.t).floor("3h")).values, "seen": d.see_aurora.astype(float).values,
    })
    out = out.dropna(subset=["m", "kp"]).reset_index(drop=True)
    out.to_pickle(cache)
    return out


def fit(before: str | None = "2024-01-01") -> np.ndarray:
    """Fit on dark-sky reports (sun below -12 deg) made before `before`; darkness is applied separately."""
    r = sightings()
    r = r[r.dark >= 0.5]
    tr = r[r.t < pd.Timestamp(before, tz="UTC")] if before else r
    return fit_boundary(tr)


def export() -> None:
    """The shipped visibility model, fitted on every dark-sky report 2014-2025."""
    theta = fit(None)
    r = sightings()
    out = {"theta": dict(zip(PARAMS, np.round(theta, 4).tolist())), "reports": int((r.dark >= 0.5).sum()),
           "period": [str(r.t.min())[:10], str(r.t.max())[:10]]}
    p = ROOT / "web" / "public" / "visibility.json"
    p.write_text(json.dumps(out))
    print("wrote", p, out["theta"])


if __name__ == "__main__":
    if sys.argv[1:] == ["export"]:
        export()
    if sys.argv[1:] == ["grid"]:
        p = ROOT / "web" / "public" / "geomag.json"
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(json.dumps(grid(), separators=(",", ":")))
        print("wrote", p)

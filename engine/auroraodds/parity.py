"""Writes web/src/lib/__fixtures__/parity.json: a frozen live snapshot plus what the Python engine computes from it.
web/src/lib/parity.test.ts must reproduce every number, so the site runs the same model as the scorecard.

  PYTHONPATH=engine .venv/bin/python -m auroraodds.parity
"""

from __future__ import annotations

import json

import numpy as np

from . import astro, blend, visibility
from .fetch import DATA
from .live import feature_row, fetch_inputs, noaa_window_max
from .model import Forecaster

ROOT = DATA.parent


def main() -> None:
    inp = fetch_inputs()
    keep_m = ("time_tag", "active", "source", "bt", "by_gsm", "bz_gsm")
    keep_w = ("time_tag", "active", "source", "proton_speed", "proton_density")
    inp["mag"] = [{k: r.get(k) for k in keep_m} for r in inp["mag"] if r.get("active")]
    inp["wind"] = [{k: r.get(k) for k in keep_w} for r in inp["wind"] if r.get("active")]
    t, row = feature_row(inp)
    m = Forecaster.from_json(json.loads((ROOT / "web" / "public" / "model.json").read_text()))
    dists = m.dist(row.values[None, :].astype(float))[0]
    bl = json.loads((ROOT / "web" / "public" / "blend.json").read_text())
    noaa_v, blended = [], []
    for h, (a, b) in enumerate(m.heads):
        v = noaa_window_max(inp["kp_swpc"], t, a, b)
        noaa_v.append(v)
        blended.append(blend.apply(dists[h][None, :], np.array([np.nan if v is None else v]), np.array(bl["tables"][h]), bl["weights"][h])[0].tolist())
    g = json.loads((ROOT / "web" / "public" / "geomag.json").read_text())
    theta = json.loads((ROOT / "web" / "public" / "visibility.json").read_text())["theta"]
    th = np.array([theta[k] for k in visibility.PARAMS])
    rng = np.random.default_rng(7)
    cases = []
    for _ in range(25):
        u = float(rng.uniform(1.6e9, 1.85e9))
        lat, lon = float(rng.uniform(-80, 80)), float(rng.uniform(-180, 180))
        mlat, mlon = visibility.lookup(g, lat, lon)
        alt, frac = astro.moon(u, lat, lon)
        kp = float(rng.uniform(0, 9))
        mlt_h = float(visibility.mlt(float(mlon), u))
        glare = float(astro.moon_glare(u, lat, lon))
        cases.append({"u": u, "lat": lat, "lon": lon, "sun": float(astro.sun_altitude(u, lat, lon)), "moon_alt": float(alt), "moon_frac": float(frac),
                      "glare": glare, "mlat": float(mlat), "mlon": float(mlon), "mlt": mlt_h, "kp": kp,
                      "p_true": float(visibility.p_true(th, abs(float(mlat)), kp, mlt_h, glare))})
    out = {"inputs": {"now": inp["now"], "mag": inp["mag"], "wind": inp["wind"], "kp": inp["kp"], "kp_swpc": inp["kp_swpc"]},
           "expected": {"issue": t.isoformat(), "features": {k: (None if np.isnan(v) else float(v)) for k, v in row.items()},
                        "dists": dists.tolist(), "noaa": noaa_v, "blended": blended}, "cases": cases}
    p = ROOT / "web" / "src" / "lib" / "__fixtures__" / "parity.json"
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(out, separators=(",", ":")))
    print("wrote", p, t)


if __name__ == "__main__":
    main()

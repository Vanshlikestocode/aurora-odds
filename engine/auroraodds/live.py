"""Live inputs: NOAA SWPC real-time solar wind (RTSW, 1-minute, from whichever L1 spacecraft is active) and Kp,
turned into the same hourly features the model was trained on. Mirrored by web/src/lib/live.ts (parity test).

OMNI, the training data, is the solar wind time-shifted from L1 to Earth's bow shock and averaged per hour.
Live data is treated the same way: each minute is shifted by the travel time (1.41 million km at the measured
speed), then averaged per hour. The issue hour t is the last whole hour the shifted data has reached, so the
~30-60 minute warning L1 gives is used, never more.
"""

from __future__ import annotations

import json
from datetime import UTC, datetime

import numpy as np
import pandas as pd
import requests

from .data import FEATURES, features, newell
from .fetch import UA

SWPC = "https://services.swpc.noaa.gov"
L1_TO_BOW_SHOCK_KM = 1.41e6  # ~1.5 million km to L1, minus ~13 Earth radii to the bow shock nose


def fetch_inputs(now: datetime | None = None) -> dict:
    now = now or datetime.now(UTC)
    s = requests.Session()
    s.headers.update(UA)

    def j(url):
        r = s.get(url, timeout=60)
        r.raise_for_status()
        return r.json()

    start = (now - pd.Timedelta(days=29)).strftime("%Y-%m-%dT%H:%M:%SZ")
    gfz = j(f"https://kp.gfz.de/app/json/?start={start}&end={now.strftime('%Y-%m-%dT%H:%M:%SZ')}&index=Kp")
    return {
        "now": now.timestamp(),
        "mag": j(f"{SWPC}/json/rtsw/rtsw_mag_1m.json"),
        "wind": j(f"{SWPC}/json/rtsw/rtsw_wind_1m.json"),
        "kp": [[t, k] for t, k in zip(gfz["datetime"], gfz["Kp"])],
        "kp_swpc": j(f"{SWPC}/products/noaa-planetary-k-index-forecast.json"),
    }


def minute_frame(mag: list, wind: list) -> pd.DataFrame:
    m = pd.DataFrame([r for r in mag if r.get("active")])
    w = pd.DataFrame([r for r in wind if r.get("active")])
    m = m.assign(t=pd.to_datetime(m.time_tag, utc=True))[["t", "bt", "by_gsm", "bz_gsm"]].set_index("t")
    w = w.assign(t=pd.to_datetime(w.time_tag, utc=True))[["t", "proton_speed", "proton_density"]].set_index("t")
    # a minute listed twice keeps its first listing (the feed is newest-first)
    m, w = m[~m.index.duplicated()], w[~w.index.duplicated()]
    df = m.join(w, how="outer").sort_index().astype(float)
    df.columns = ["b", "by", "bz", "v", "n"]
    return df


def known_kp(kp_rows: list, now_s: float) -> pd.Series:
    """Kp blocks (index = block start) that have ended by now."""
    s = pd.Series({pd.Timestamp(t): float(k) for t, k in kp_rows if k is not None and float(k) >= 0}).sort_index()
    s.index = pd.DatetimeIndex(s.index).tz_convert("UTC") if s.index.tz else pd.DatetimeIndex(s.index).tz_localize("UTC")
    return s[s.index + pd.Timedelta(hours=3) <= pd.Timestamp(now_s, unit="s", tz="UTC")]


def hourly_live(df: pd.DataFrame) -> tuple[pd.DataFrame, pd.Timestamp]:
    """Shift each minute to the bow shock and average per hour. Returns (hours, issue hour t)."""
    v = df.v.ffill(limit=10).bfill(limit=10)
    shift = pd.to_timedelta((L1_TO_BOW_SHOCK_KM / v.clip(lower=200)).fillna(3600), unit="s")
    d = df.copy()
    d.index = df.index + shift.values
    d = d.sort_index()
    t = d.index.max().floor("h")
    hours = d.groupby(d.index.floor("h")).mean()
    counts = d.groupby(d.index.floor("h")).count()
    hours[counts < 20] = np.nan  # a mostly empty hour is a gap, as in OMNI
    hours = hours[hours.index < t]
    hours["p"] = 2e-6 * hours.n * hours.v**2  # OMNI's flow pressure formula when alpha/proton ratio is missing
    return hours, t


def feature_row(inp: dict) -> tuple[pd.Timestamp, pd.Series]:
    hours, t = hourly_live(minute_frame(inp["mag"], inp["wind"]))
    kp = known_kp(inp["kp"], inp["now"])
    idx = pd.date_range(t - pd.Timedelta(days=28, hours=1), t, freq="h")
    h = hours.reindex(idx)
    h = h.ffill(limit=3)
    h["nc"] = newell(h.v, h.by, h.bz)
    h["kp_hour"] = kp.reindex(idx, method="ffill", tolerance=pd.Timedelta(hours=3))
    f = features(h, kp)
    return t, f.loc[t, FEATURES]


def noaa_window_max(kp_swpc: list, t: pd.Timestamp, a: int, b: int) -> float | None:
    """NOAA's predicted (or estimated) Kp, max over hours [t+a, t+b), from the live 3-day forecast product."""
    rows = kp_swpc[1:] if kp_swpc and isinstance(kp_swpc[0], list) else kp_swpc
    blocks = {}
    for r in rows:
        tt, k = (r["time_tag"], r["kp"]) if isinstance(r, dict) else (r[0], r[1])
        blocks[pd.Timestamp(tt, tz="UTC") if pd.Timestamp(tt).tz is None else pd.Timestamp(tt)] = float(k)
    starts = pd.date_range(t + pd.Timedelta(hours=a), t + pd.Timedelta(hours=b - 1), freq="h").floor("3h").unique()
    vals = [blocks.get(s) for s in starts]
    return None if any(v is None for v in vals) else max(vals)


if __name__ == "__main__":
    inp = fetch_inputs()
    t, row = feature_row(inp)
    print(t, json.dumps(row.round(3).to_dict()))

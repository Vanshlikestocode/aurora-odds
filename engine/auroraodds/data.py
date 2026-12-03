"""Hourly tables from OMNI (solar wind at the bow shock) and GFZ Kp, plus model features and targets.

Time convention: an issue time t is a whole UTC hour. Features use only OMNI hours that ended by t and Kp blocks
that ended by t. Targets are the largest Kp over the hours [t, t + H).
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd

from .fetch import DATA

HORIZONS = (3, 6, 12)
# model heads: (start, end) hours after issue; the first three are the "next H hours" windows, the last three
# split the night into 3-hour segments so each hour gets its own odds
HEADS = ((0, 3), (0, 6), (0, 12), (3, 6), (6, 9), (9, 12))
HEAD_NAMES = tuple(f"y{a}_{b}" for a, b in HEADS)
# OMNI word (1-based) -> (name, fill value)
OMNI_COLS = {9: ("b", 999.9), 16: ("by", 999.9), 17: ("bz", 999.9), 24: ("n", 999.9), 25: ("v", 9999.0), 29: ("p", 99.99)}


def load_omni(first: int = 1998, last: int = 2026, root: Path = DATA / "omni") -> pd.DataFrame:
    frames = []
    for y in range(first, last + 1):
        f = root / f"omni2_{y}.dat"
        if not f.exists():
            continue
        a = np.loadtxt(f, usecols=[0, 1, 2] + [w - 1 for w in OMNI_COLS], ndmin=2)
        t = pd.to_datetime(a[:, 0].astype(int).astype(str), format="%Y") + pd.to_timedelta(a[:, 1] - 1, "D") + pd.to_timedelta(a[:, 2], "h")
        df = pd.DataFrame(a[:, 3:], index=t.tz_localize("UTC"), columns=[n for n, _ in OMNI_COLS.values()])
        for (name, fill) in OMNI_COLS.values():
            df.loc[df[name] >= fill * 0.999, name] = np.nan
        frames.append(df)
    out = pd.concat(frames).sort_index()
    return out[~out.index.duplicated()]


def load_kp(path: Path = DATA / "kp" / "Kp_ap_since_1932.txt") -> pd.Series:
    """3-hourly Kp (GFZ, definitive + nowcast), indexed by block start."""
    a = np.loadtxt(path, comments="#", usecols=(0, 1, 2, 3, 7))
    t = pd.to_datetime({"year": a[:, 0], "month": a[:, 1], "day": a[:, 2]}) + pd.to_timedelta(a[:, 3], "h")
    s = pd.Series(a[:, 4], index=pd.DatetimeIndex(t).tz_localize("UTC"), name="kp")
    return s[s >= 0]


def newell(v, by, bz):
    """Newell et al. (2007) coupling dPhi/dt = v^(4/3) Bt^(2/3) sin^(8/3)(theta/2), scaled to ~O(1)."""
    bt = np.sqrt(by**2 + bz**2)
    theta = np.arctan2(by, bz)
    return 1e-4 * np.abs(v) ** (4 / 3) * bt ** (2 / 3) * np.abs(np.sin(theta / 2)) ** (8 / 3)


def hourly(omni: pd.DataFrame, kp: pd.Series) -> pd.DataFrame:
    idx = pd.date_range(max(omni.index[0], kp.index[0]), min(omni.index[-1], kp.index[-1] + pd.Timedelta(hours=2)), freq="h")
    h = omni.reindex(idx)
    # short gaps happen at L1; carry the last good value up to 3 h, like the live feed does
    h = h.ffill(limit=3)
    h["nc"] = newell(h.v, h.by, h.bz)
    h["kp_hour"] = kp.reindex(idx, method="ffill", tolerance=pd.Timedelta(hours=3))  # Kp of the block containing the hour
    return h


FEATURES = [
    "nc_1", "nc_3", "nc_6", "nc_12", "nc_24", "bz_1", "bz_min3", "bz_3", "by_1", "b_1", "v_1", "v_max6", "n_1", "p_1", "p_max3",
    "kp_last", "kp_max24", "kp_mean24", "kp_27", "kp_27max12", "kp_mean27d",
    "doy_s", "doy_c", "ut_s", "ut_c", "gap",
]


def features(h: pd.DataFrame, kp: pd.Series) -> pd.DataFrame:
    """Features for issue time t = each index hour, using only data that ended by t."""
    past = h.shift(1)  # OMNI hour t-1 is the last complete hour at t
    f = pd.DataFrame(index=h.index)
    nc = np.log1p(past.nc)
    f["nc_1"] = nc
    for w in (3, 6, 12, 24):
        f[f"nc_{w}"] = nc.rolling(w, min_periods=1).mean()
    f["bz_1"] = past.bz
    f["bz_min3"] = past.bz.rolling(3, min_periods=1).min()
    f["bz_3"] = past.bz.rolling(3, min_periods=1).mean()
    f["by_1"] = past.by
    f["b_1"] = past.b
    f["v_1"] = past.v
    f["v_max6"] = past.v.rolling(6, min_periods=1).max()
    f["n_1"] = np.log1p(past.n)
    f["p_1"] = np.log1p(past.p)
    f["p_max3"] = np.log1p(past.p.rolling(3, min_periods=1).max())
    f["gap"] = past[["bz", "v"]].isna().any(axis=1).astype(float)

    # Kp blocks that have ended by t: block start <= t - 3h
    kp_known = kp.copy()
    kp_known.index = kp_known.index + pd.Timedelta(hours=3)  # index by block end
    k = kp_known.reindex(h.index, method="ffill")
    f["kp_last"] = k
    kh = kp_known.reindex(h.index).ffill()
    f["kp_max24"] = kh.rolling(24, min_periods=1).max()
    f["kp_mean24"] = kh.rolling(24, min_periods=1).mean()
    f["kp_mean27d"] = kh.rolling(27 * 24, min_periods=24).mean()
    hour_kp = h.kp_hour
    f["kp_27"] = hour_kp.shift(27 * 24)  # same hour one solar rotation ago (recurrent high-speed streams)
    f["kp_27max12"] = hour_kp.shift(27 * 24 - 11).rolling(12, min_periods=1).max()  # max over [t-27d, t-27d+12h)
    doy = h.index.dayofyear.values
    ut = h.index.hour.values
    f["doy_s"], f["doy_c"] = np.sin(2 * np.pi * doy / 365.25), np.cos(2 * np.pi * doy / 365.25)
    f["ut_s"], f["ut_c"] = np.sin(2 * np.pi * ut / 24), np.cos(2 * np.pi * ut / 24)
    return f[FEATURES]


def targets(h: pd.DataFrame) -> pd.DataFrame:
    """Largest Kp over hours [t+a, t+b) for each head."""
    k = h.kp_hour
    out = {}
    for (a, b), name in zip(HEADS, HEAD_NAMES):
        fwd = k[::-1].rolling(b - a, min_periods=b - a).max()[::-1]  # max over [t, t + b - a)
        out[name] = fwd.shift(-a)
    return pd.DataFrame(out)


def table(first: int = 1998, last: int = 2026) -> pd.DataFrame:
    omni, kp = load_omni(first, last), load_kp()
    kp = kp[kp.index >= pd.Timestamp(f"{first - 1}-11-01", tz="UTC")]
    h = hourly(omni, kp)
    return features(h, kp).join(targets(h)).join(h[["kp_hour"]])

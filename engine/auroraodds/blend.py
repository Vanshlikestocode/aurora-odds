"""Blend the L1 model with NOAA's 3-day Kp forecast.

The L1 model sees the solar wind under an hour before it arrives; NOAA's forecasters see coronal mass ejections
leave the Sun days ahead. The published distribution is a mixture:

    P(y) = (1 - w) * P_model(y) + w * P_noaa(y | NOAA's forecast Kp for the window)

P_noaa is how the highest Kp actually turned out after NOAA forecast a given value (7 bins, smoothed toward the
overall spread). The weight w is learned per model head and per NOAA bin, so NOAA can count for more when it
forecasts a storm (it sees coronal mass ejections leave the Sun) than on quiet days. Bins with fewer than 40
hours keep the weight of the bin below them. Learned only from earlier hours; with no NOAA forecast, w = 0.
"""

from __future__ import annotations

import json

import numpy as np

from .model import LEVELS, interval, sig

BINS = np.array([2.0, 3.0, 4.0, 5.0, 6.0, 7.0])  # NOAA forecast Kp -> bin 0..6 (<=2, (2,3], ..., >7)
WEIGHTS = np.round(np.arange(0, 0.96, 0.02), 2)


def noaa_bin(v):
    return np.searchsorted(BINS, np.asarray(v, float) - 1e-6, side="left")


def level_index(y):
    return np.clip(np.round(np.asarray(y, float) * 3).astype(int), 0, 27)


def dist_from_params(mu, s):
    """mu, s: (nets, n) -> (n, 28) ensemble distribution."""
    lo, hi = interval(LEVELS)
    F = lambda e: sig((e[None, None, :] - mu[..., None]) / s[..., None])
    return (F(hi) - F(lo)).mean(0)


def fit_table(v, y, prior=5.0):
    """P(y level | NOAA bin), smoothed toward the overall spread of y."""
    ok = ~np.isnan(v) & ~np.isnan(y)
    b, yl = noaa_bin(v[ok]), level_index(y[ok])
    marg = np.bincount(yl, minlength=28) + 0.5
    marg = marg / marg.sum()
    counts = np.zeros((len(BINS) + 1, 28))
    np.add.at(counts, (b, yl), 1)
    return (counts + prior * marg) / (counts.sum(1, keepdims=True) + prior)


def fit_weight(dmodel, v, y, table, min_n=40):
    """One weight per NOAA bin (list of 7)."""
    ok = ~np.isnan(v) & ~np.isnan(y)
    b = noaa_bin(v[ok])
    pm = dmodel[ok, level_index(y[ok])]
    pn = table[b, level_index(y[ok])]
    out, prev = [], 0.0
    for k in range(len(BINS) + 1):
        m = b == k
        if m.sum() < min_n:
            out.append(prev)
            continue
        ll = [np.mean(np.log((1 - w) * pm[m] + w * pn[m] + 1e-12)) for w in WEIGHTS]
        prev = float(WEIGHTS[int(np.argmax(ll))])
        out.append(prev)
    return out


def apply(dmodel, v, table, w):
    out = dmodel.copy()
    ok = ~np.isnan(v)
    b = noaa_bin(v[ok])
    wb = np.asarray(w)[b][:, None]
    out[ok] = (1 - wb) * dmodel[ok] + wb * table[b]
    return out


def to_json(tables, weights) -> dict:
    return {"bins": BINS.tolist(), "weights": weights, "tables": [np.round(t, 6).tolist() for t in tables]}


def save(path, tables, weights):
    path.write_text(json.dumps(to_json(tables, weights), separators=(",", ":")))

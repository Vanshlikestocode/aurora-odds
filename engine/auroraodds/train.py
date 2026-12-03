"""Time-honest training: for each test year Y (2015-2026) fit only on 1998..Y-1, then predict Y. Then fit the
shipped model on everything.

  PYTHONPATH=engine .venv/bin/python -m auroraodds.train rolling   # data/preds.npz (hours 2015-2026)
  PYTHONPATH=engine .venv/bin/python -m auroraodds.train final     # web/public/model.json
"""

from __future__ import annotations

import argparse
import json
import os
import time

import numpy as np
import pandas as pd

from .data import FEATURES, HEAD_NAMES, HEADS, table
from .fetch import DATA
from .model import Forecaster

ROOT = DATA.parent
SEEDS = 4


def load() -> pd.DataFrame:
    p = DATA / "table.pkl"
    t = pd.read_pickle(p) if p.exists() else table()
    # stop where OMNI stops (it lags real time by a few weeks)
    end = t.v_1.last_valid_index()
    return t[t.index <= end]


def fit(train: pd.DataFrame, seeds: int = SEEDS) -> Forecaster:
    train = train.dropna(subset=list(HEAD_NAMES), how="all")
    m = Forecaster.fit(train[FEATURES].values, train[list(HEAD_NAMES)].values, seeds=seeds)
    m.heads = HEADS
    return m


def rolling(first: int = 2015, last: int = 2026) -> None:
    t = load()
    idx, mus, ss = [], [], []
    for y in range(first, last + 1):
        t0 = time.time()
        start = pd.Timestamp(f"{y}-01-01", tz="UTC")
        train = t[t.index < start - pd.Timedelta(hours=12)]  # no target overlaps the test year
        test = t[(t.index >= start) & (t.index < pd.Timestamp(f"{y + 1}-01-01", tz="UTC"))]
        m = fit(train)
        mu, s = m.params(test[FEATURES].values)
        idx.append(test.index.values)
        mus.append(mu.astype(np.float32))
        ss.append(s.astype(np.float32))
        print(f"{y}: trained on {len(train)} h, predicted {len(test)} h ({time.time() - t0:.0f}s)", flush=True)
    np.savez_compressed(DATA / "preds.npz", t=np.concatenate(idx).astype("datetime64[s]").astype(np.int64),
                        mu=np.concatenate(mus, 1), s=np.concatenate(ss, 1))


def final() -> None:
    t = load()
    m = fit(t)
    out = m.to_json()
    out["features"] = FEATURES
    out["trained_through"] = str(t.index[-1])
    out["trained_hours"] = len(t)
    path = ROOT / "web" / "public" / "model.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(out, separators=(",", ":")))
    print("wrote", path, os.path.getsize(path), "bytes")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("what", choices=["rolling", "final"])
    a = ap.parse_args()
    rolling() if a.what == "rolling" else final()

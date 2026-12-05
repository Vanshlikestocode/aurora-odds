"""Live scoring, run every hour by .github/workflows/live.yml (forecasts are kept once per issue hour).

  log    forecast now from live L1 data, next to NOAA's live Kp forecast and persistence -> live/forecasts.jsonl
  score  once a window has closed and GFZ has published its Kp, score every logged forecast -> live/scores.json

  PYTHONPATH=engine python -m auroraodds.score log
  PYTHONPATH=engine python -m auroraodds.score score
"""

from __future__ import annotations

import json
import sys
from datetime import UTC, datetime
from pathlib import Path

import numpy as np
import pandas as pd
import requests

from . import blend
from .fetch import UA
from .live import feature_row, fetch_inputs, known_kp, noaa_window_max
from .model import LEVELS, Forecaster

ROOT = Path(__file__).resolve().parents[2]
LIVE = ROOT / "live"
KS = (3, 4, 5, 6, 7, 8)
HEADS = ((0, 3), (0, 6), (0, 12))


def thr(k):
    return k - 1 / 3 - 1e-6


def log(now: datetime | None = None) -> dict:
    inp = fetch_inputs(now)
    t, row = feature_row(inp)
    m = Forecaster.from_json(json.loads((ROOT / "web" / "public" / "model.json").read_text()))
    mu, s = m.params(row.values[None, :].astype(float))
    bl = json.loads((ROOT / "web" / "public" / "blend.json").read_text())
    rec = {"issue": t.isoformat(), "logged": datetime.now(UTC).isoformat(timespec="seconds"),
           "kp_now": None if pd.isna(row.kp_last) else float(row.kp_last), "gap": int(row.gap), "heads": {}}
    for h, (a, b) in enumerate(HEADS):
        v = noaa_window_max(inp["kp_swpc"], t, a, b)
        d = blend.dist_from_params(mu[:, :, h], s[:, :, h])
        mixed = blend.apply(d, np.array([np.nan if v is None else v]), np.array(bl["tables"][h]), bl["weights"][h])
        p = {str(k): round(float(mixed[0, LEVELS >= thr(k)].sum()), 5) for k in KS}
        p_l1 = {str(k): round(float(d[0, LEVELS >= thr(k)].sum()), 5) for k in KS}
        rec["heads"][f"{b}h"] = {"p": p, "p_l1": p_l1, "noaa_kp": v}
    LIVE.mkdir(exist_ok=True)
    f = LIVE / "forecasts.jsonl"
    seen = {json.loads(line)["issue"] for line in f.read_text().splitlines()} if f.exists() else set()
    if rec["issue"] not in seen:
        with f.open("a") as fh:
            fh.write(json.dumps(rec) + "\n")
    print("logged", rec["issue"], rec["heads"]["12h"]["p"])
    return rec


def gfz_kp(start: pd.Timestamp, end: pd.Timestamp) -> pd.Series:
    r = requests.get("https://kp.gfz.de/app/json/", params={"start": start.strftime("%Y-%m-%dT%H:%M:%SZ"), "end": end.strftime("%Y-%m-%dT%H:%M:%SZ"),
                                                         "index": "Kp"}, headers=UA, timeout=60)
    r.raise_for_status()
    d = r.json()
    return known_kp(list(zip(d["datetime"], d["Kp"])), end.timestamp())


def score(now: datetime | None = None) -> dict:
    now_ts = pd.Timestamp(now or datetime.now(UTC))
    f = LIVE / "forecasts.jsonl"
    recs = [json.loads(line) for line in f.read_text().splitlines()] if f.exists() else []
    rows = []
    if recs:
        kp = gfz_kp(pd.Timestamp(recs[0]["issue"]) - pd.Timedelta(hours=6), now_ts)
        for r in recs:
            t = pd.Timestamp(r["issue"])
            for (a, b) in HEADS:
                hours = pd.date_range(t + pd.Timedelta(hours=a), t + pd.Timedelta(hours=b - 1), freq="h").floor("3h").unique()
                if not all(x in kp.index for x in hours):
                    continue  # window not closed, or GFZ has not published it yet
                kp_max = float(kp.reindex(hours).max())
                hd = r["heads"][f"{b}h"]
                for k in KS:
                    rows.append({"issue": r["issue"], "head": f"{b}h", "k": k, "p_model": hd["p"][str(k)], "noaa_kp": hd["noaa_kp"],
                                 "kp_now": r["kp_now"], "kp_max": kp_max, "hit": kp_max >= thr(k)})
    df = pd.DataFrame(rows)
    summary, recent = [], []
    if len(df):
        d12 = df[df["head"] == "12h"]
        for k, g in d12.groupby("k"):
            y = g.hit.astype(float).values
            noaa = g.noaa_kp.astype(float).values
            ok = ~np.isnan(noaa)
            summary.append({"k": int(k), "n": len(g), "events": int(y.sum()), "model": float(np.mean((g.p_model.values - y) ** 2)),
                            "noaa": float(np.mean(((noaa[ok] >= thr(k)).astype(float) - y[ok]) ** 2)) if ok.any() else None,
                            "persistence": float(np.mean(((g.kp_now.fillna(-1).values >= thr(k)).astype(float) - y) ** 2))})
        rec = d12[d12.k.isin([3, 5])].sort_values("issue", ascending=False).head(16)
        recent = [{k: (bool(v) if k == "hit" else v) for k, v in r.items() if k != "head"} for r in rec.to_dict("records")]
    out = {"updated": now_ts.isoformat(), "logged": len(recs), "scored": int(df.issue.nunique()) if len(df) else 0,
           "summary": summary, "recent": recent}
    (LIVE / "scores.json").write_text(json.dumps(out, indent=1, default=float))
    print("scored", out["scored"], "of", out["logged"])
    return out


if __name__ == "__main__":
    {"log": log, "score": score}[sys.argv[1]]()

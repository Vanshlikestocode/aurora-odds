"""The scorecard: every hour of 2015-2026, forecast with models that only saw earlier years, scored against GFZ
Kp, next to NOAA's own forecasts and persistence. Then the sightings test: did people actually see it?

  PYTHONPATH=engine .venv/bin/python -m auroraodds.backtest      # web/public/scorecard.json
"""

from __future__ import annotations

import json

import numpy as np
import pandas as pd

from . import blend, noaa, visibility
from .data import HEAD_NAMES, HEADS
from .fetch import DATA
from .model import HALF, interval, sig
from .train import load

ROOT = DATA.parent
THRESHOLDS = (2, 3, 4, 5, 6, 7, 8)  # Kp >= k, with k- counted (5- = 4.67 is G1)
SCORED_HEADS = (0, 1, 2)  # next 3, 6, 12 hours
LEVELS = np.round(np.arange(0, 9.01, 1 / 3), 3)
STORMS = {"may-2024": ("2024-05-09", "2024-05-13", "10-11 May 2024 (Gannon storm, Kp 9)"),
          "oct-2024": ("2024-10-09", "2024-10-12", "10-11 October 2024 (Kp 9-)")}


def thr(k):
    return k - 1 / 3 - 1e-6


def model_prob(mu, s, k):
    """mu, s: (nets, n). P(window max >= k)."""
    return sig((mu - (thr(k) + 1e-6 - HALF)) / s).mean(0)


def model_dist(mu, s):
    lo, hi = interval(LEVELS)
    F = lambda e: sig((e[None, None, :] - mu[..., None]) / s[..., None])
    return (F(hi) - F(lo)).mean(0)  # (n, 28)


def prob(dist, k):
    return dist[:, LEVELS >= thr(k)].sum(1)


def brier(p, y):
    return float(np.mean((p - y) ** 2))


def reliability(p, y, bins=10):
    b = np.minimum((p * bins).astype(int), bins - 1)
    out = []
    for i in range(bins):
        m = b == i
        if m.sum():
            out.append({"pred": round(float(p[m].mean()), 4), "obs": round(float(y[m].mean()), 4), "n": int(m.sum())})
    return out


def clim_persistence(train_kp_last, train_y, kp_last, k, prior=20):
    """P(window max >= k | Kp now), from earlier years, shrunk toward the overall rate in sparse bins."""
    ok = ~np.isnan(train_y) & ~np.isnan(train_kp_last)
    train_y, train_kp_last = train_y[ok], train_kp_last[ok]
    yb = (train_y >= thr(k)).astype(float)
    base = yb.mean()
    key = np.round(train_kp_last * 3).astype(int)
    hits = np.bincount(key, weights=yb, minlength=28)
    n = np.bincount(key, minlength=28)
    rate = (hits + prior * base) / (n + prior)
    return rate[np.clip(np.round(np.nan_to_num(kp_last) * 3).astype(int), 0, 27)]


def recalibrate(pred_train, y_train, pred_test, k, prior=10):
    """Map a deterministic forecast value to an observed frequency (same shrinkage as above)."""
    ok = ~np.isnan(pred_train)
    yb = (y_train[ok] >= thr(k)).astype(float)
    key = np.clip(np.round(pred_train[ok] * 3).astype(int), 0, 27)
    base = yb.mean()
    rate = (np.bincount(key, weights=yb, minlength=28) + prior * base) / (np.bincount(key, minlength=28) + prior)
    out = np.full(len(pred_test), np.nan)
    m = ~np.isnan(pred_test)
    out[m] = rate[np.clip(np.round(pred_test[m] * 3).astype(int), 0, 27)]
    return out


def kp_scores(t: pd.DataFrame, full: pd.DataFrame, P: dict) -> dict:
    years = t.index.year.values
    res = {"heads": [], "storms": {}}
    nf = {}
    for kind in ("3day", "daypre"):
        fc = noaa.load(kind)
        nf[kind] = {h: noaa.window_max(fc, t.index, *HEADS[h]) for h in SCORED_HEADS} if len(fc) else {}
    for h in SCORED_HEADS:
        y = t[HEAD_NAMES[h]].values
        valid = ~np.isnan(y)
        for k in THRESHOLDS:
            yb = (y >= thr(k)).astype(float)
            pm = prob(P["dist"][h], k)
            pb = prob(P["blend"][h], k)
            pp = (np.nan_to_num(t.kp_last.values, nan=-1) >= thr(k)).astype(float)
            pc = np.full(len(t), np.nan)
            for yr in np.unique(years):
                tr = full[full.index < pd.Timestamp(f"{yr}-01-01", tz="UTC") - pd.Timedelta(hours=12)]  # earlier years only
                m = years == yr
                pc[m] = clim_persistence(tr.kp_last.values, tr[HEAD_NAMES[h]].values, t.kp_last.values[m], k)
            row = {"head": f"{HEADS[h][1]}h", "k": k, "n": int(valid.sum()), "events": int(yb[valid].sum()),
                   "model": brier(pb[valid], yb[valid]), "l1_only": brier(pm[valid], yb[valid]), "persistence": brier(pp[valid], yb[valid]),
                   "climatology_persistence": brier(pc[valid], yb[valid]),
                   "reliability": {"model": reliability(pb[valid], yb[valid]), "l1_only": reliability(pm[valid], yb[valid]), "climatology_persistence": reliability(pc[valid], yb[valid])}}
            for kind, by_head in nf.items():
                if not by_head:
                    continue
                pred = by_head[h]
                m = valid & ~np.isnan(pred)
                raw = (pred >= thr(k)).astype(float)
                # NOAA recalibrated leave-one-year-out: it may even learn from later years (favours NOAA)
                cal = np.full(len(t), np.nan)
                for yr in np.unique(years[m]):
                    tr = m & (years != yr)
                    cal[m & (years == yr)] = recalibrate(pred[tr], y[tr], pred[m & (years == yr)], k)
                row[f"noaa_{kind}"] = {"n": int(m.sum()), "events": int(yb[m].sum()), "raw": brier(raw[m], yb[m]),
                                       "recalibrated": brier(cal[m], yb[m]), "model_same_hours": brier(pb[m], yb[m]), "l1_only_same_hours": brier(pm[m], yb[m]),
                                       "persistence_same_hours": brier(pp[m], yb[m]),
                                       "climatology_persistence_same_hours": brier(pc[m], yb[m]),
                                       "reliability_recalibrated": reliability(cal[m], yb[m])}
            res["heads"].append(row)
            print(f"{HEADS[h][1]:>2}h Kp>={k}: blend {row['model']:.4f} l1 {row['l1_only']:.4f} clim-pers {row['climatology_persistence']:.4f} "
                  f"pers {row['persistence']:.4f} " + " ".join(f"{kk} {row[f'noaa_{kk}']['recalibrated']:.4f}/{row[f'noaa_{kk}']['model_same_hours']:.4f}"
                                                         for kk in nf if f"noaa_{kk}" in row), flush=True)
    for key, (a, b, label) in STORMS.items():
        m = (t.index >= pd.Timestamp(a, tz="UTC")) & (t.index < pd.Timestamp(b, tz="UTC"))
        series = []
        for i in np.where(m)[0]:
            row = {"t": t.index[i].isoformat(), "kp_now": round(float(t.kp_last.iloc[i]), 2), "kp_max3": float(t[HEAD_NAMES[0]].iloc[i])}
            for k in (5, 7, 8):
                row[f"p{k}"] = round(float(prob(P["blend"][0][i:i + 1], k)[0]), 4)
            row["p7_l1"] = round(float(prob(P["dist"][0][i:i + 1], 7)[0]), 4)
            if nf.get("3day"):
                v = nf["3day"][0][i]
                row["noaa_kp"] = None if np.isnan(v) else float(v)
            series.append(row)
        res["storms"][key] = {"label": label, "series": series}
    return res


def sightings_test(t: pd.DataFrame, P: dict, theta: np.ndarray) -> dict:
    """Forecast each 2024-2025 report from 1, 4 or 7 hours before it, compared with what the observer saw."""
    r = visibility.sightings()
    r = r[(r.dark >= 0.5) & (r.t >= pd.Timestamp("2024-01-01", tz="UTC"))].reset_index(drop=True)
    pos = {ts: i for i, ts in enumerate(t.index)}
    fc3 = noaa.load("3day")
    out = {"n": len(r), "seen_rate": round(float(r.seen.mean()), 3), "leads": []}
    eps = theta[7]
    for lead, h in ((1, 0), (4, 3), (7, 4)):
        issue = pd.DatetimeIndex(r.t).floor("h") - pd.Timedelta(hours=lead)
        idx = np.array([pos.get(x, -1) for x in issue])
        ok = idx >= 0
        rr = r[ok]
        ii = idx[ok]
        d = P["blend"][h][ii]  # (n, 28)
        pt = visibility.p_true(theta, rr.m.values[:, None], LEVELS[None, :], rr.mlt.values[:, None], rr.glare.values[:, None])
        y = rr.seen.values
        rep = lambda p: eps + (1 - eps) * p
        p_model = rep((d * pt).sum(1))
        p_l1 = rep((P["dist"][h][ii] * pt).sum(1))
        kp_now = t.kp_last.values[ii]
        p_pers = rep(visibility.p_true(theta, rr.m.values, kp_now, rr.mlt.values, rr.glare.values))
        p_oracle = rep(visibility.p_true(theta, rr.m.values, rr.kp.values, rr.mlt.values, rr.glare.values))
        nk = noaa.window_max(fc3, issue[ok], lead, lead + 1)
        m = ~np.isnan(nk)
        p_noaa = rep(visibility.p_true(theta, rr.m.values[m], nk[m], rr.mlt.values[m], rr.glare.values[m]))
        p_rule = rep(visibility.rule_of_thumb(rr.m.values[m], nk[m]))
        row = {"lead_h": lead, "n": int(ok.sum()), "model": brier(p_model, y), "l1_only": brier(p_l1, y), "persistence": brier(p_pers, y),
               "oracle_actual_kp": brier(p_oracle, y), "always_average": brier(np.full(len(y), r.seen.mean()), y),
               "noaa_n": int(m.sum()), "noaa_kp_our_visibility": brier(p_noaa, y[m]), "noaa_kp_view_line": brier(p_rule, y[m]),
               "model_same_reports": brier(p_model[m], y[m]), "reliability": reliability(p_model, y)}
        out["leads"].append(row)
        print("sightings", {k: (round(v, 4) if isinstance(v, float) else v) for k, v in row.items() if k != "reliability"}, flush=True)
    # where people actually saw it, by Kp, against the view line and our 50% boundary
    seen = []
    for k in range(1, 10):
        g = r[(r.kp >= k - 0.5) & (r.kp < k + 0.5)]
        for lo in range(30, 72, 2):
            gg = g[(g.m >= lo) & (g.m < lo + 2)]
            if len(gg) >= 8:
                seen.append({"kp": k, "mlat": lo + 1, "seen": round(float(gg.seen.mean()), 3), "n": len(gg)})
    out["map"] = seen
    out["boundary"] = [{"kp": k, "ours": round(float(visibility.boundary(theta, k, 0, 0)), 2), "view_line": round(66.5 - 2.05 * k, 2)}
                       for k in range(10)]
    return out


def blend_all(t: pd.DataFrame, mu, s):
    """Model and blended distributions for every head; the blend for year Y learns only from hours before Y.
    Also writes the shipped blend (web/public/blend.json), learned from every hour with a NOAA forecast."""
    fc3 = noaa.load("3day")
    years = t.index.year.values
    dist, mixed, weights, tables, final_w = {}, {}, {}, [], []
    for h in range(len(HEADS)):
        d = blend.dist_from_params(mu[:, :, h], s[:, :, h])
        v = noaa.window_max(fc3, t.index, *HEADS[h])
        y = t[HEAD_NAMES[h]].values
        out = d.copy()
        weights[f"{HEADS[h][0]}-{HEADS[h][1]}h"] = {}
        for yr in range(2023, int(years.max()) + 1):
            tr, te = years < yr, years == yr
            table = blend.fit_table(v[tr], y[tr])
            w = blend.fit_weight(d[tr], v[tr], y[tr], table)
            out[te] = blend.apply(d[te], v[te], table, w)
            weights[f"{HEADS[h][0]}-{HEADS[h][1]}h"][str(yr)] = w
        table = blend.fit_table(v, y)
        tables.append(table)
        final_w.append(blend.fit_weight(d, v, y, table))
        dist[h], mixed[h] = d, out
        print("blend", HEADS[h], weights[f"{HEADS[h][0]}-{HEADS[h][1]}h"], "shipped", final_w[-1], flush=True)
    blend.save(ROOT / "web" / "public" / "blend.json", tables, final_w)
    return dist, mixed, weights


def main() -> None:
    t = load()
    z = np.load(DATA / "preds.npz")
    tt = pd.DatetimeIndex(pd.to_datetime(z["t"], unit="s", utc=True))
    t_test = t.reindex(tt)
    P = {"mu": z["mu"], "s": z["s"]}
    P["dist"], P["blend"], out_w = blend_all(t_test, z["mu"], z["s"])
    # last few hours have no complete target window yet
    out = {"generated": pd.Timestamp.now(tz="UTC").isoformat(), "period": [str(tt[0]), str(tt[-1])], "hours": len(tt)}
    out["blend_weights"] = out_w
    out["kp"] = kp_scores(t_test, t, P)
    theta = visibility.fit("2024-01-01")
    out["visibility"] = {"theta": dict(zip(visibility.PARAMS, np.round(theta, 4).tolist())),
                         "train": "reports before 2024", "test": sightings_test(t_test, P, theta)}
    p = ROOT / "web" / "public" / "scorecard.json"
    p.write_text(json.dumps(out, separators=(",", ":")))
    print("wrote", p)


if __name__ == "__main__":
    main()

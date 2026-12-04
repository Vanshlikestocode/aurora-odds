"""Storm replays for the site: each hour of the 2024 superstorms, our forecast made one hour before (from the
rolling backtest, trained only on years before 2024), NOAA's forecast Kp, the measured Kp, and the Aurorasaurus
reports made that hour (dark sky; non-sightings only under a clear sky).

  PYTHONPATH=engine .venv/bin/python -m auroraodds.replay     # web/public/replay.json
"""

from __future__ import annotations

import json

import numpy as np
import pandas as pd

from . import blend, noaa, visibility
from .fetch import DATA
from .model import LEVELS
from .train import load

ROOT = DATA.parent
STORMS = [
    ("may-2024", "10-11 May 2024", "2024-05-10 15:00", "2024-05-11 11:00"),
    ("oct-2024", "10-11 October 2024", "2024-10-10 14:00", "2024-10-11 08:00"),
]


def median_kp(d):
    return float(LEVELS[int(np.searchsorted(np.cumsum(d), 0.5))])


def main() -> None:
    t = load()
    z = np.load(DATA / "preds.npz")
    idx = {ts: i for i, ts in enumerate(pd.to_datetime(z["t"], unit="s", utc=True))}
    fc3 = noaa.load("3day")
    r = visibility.sightings()
    r = r[r.dark >= 0.5]
    out = []
    for key, label, a, b in STORMS:
        hours = pd.date_range(pd.Timestamp(a, tz="UTC"), pd.Timestamp(b, tz="UTC"), freq="h")
        issues = hours - pd.Timedelta(hours=1)
        nk = noaa.window_max(fc3, issues, 1, 2)
        rows = []
        for h, issue, v in zip(hours, issues, nk):
            i = idx[issue]
            d = blend.dist_from_params(z["mu"][:, i:i + 1, 0], z["s"][:, i:i + 1, 0])[0]  # the 2024 blend weight was 0
            g = r[(r.t >= h) & (r.t < h + pd.Timedelta(hours=1))]
            rows.append({
                "t": h.isoformat(), "kp": float(t.kp_hour.loc[h]), "kp_ours": median_kp(d),
                "p7": round(float(d[LEVELS >= 7 - 1 / 3 - 1e-6].sum()), 4), "noaa_kp": None if np.isnan(v) else float(v),
                "reports": [[round(float(x), 2), round(float(y), 2), int(s)] for x, y, s in zip(g.lat, g.lon, g.seen)],
            })
        out.append({"key": key, "label": label, "hours": rows})
        n = sum(len(x["reports"]) for x in rows)
        print(key, len(rows), "hours,", n, "reports")
    (ROOT / "web" / "public" / "replay.json").write_text(json.dumps(out, separators=(",", ":")))


if __name__ == "__main__":
    main()

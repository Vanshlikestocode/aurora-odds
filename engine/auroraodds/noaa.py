"""Parse NOAA SWPC's archived forecasts into one table of predicted 3-hour K values, keyed by when each forecast
was issued, so a backtest at time t only sees forecasts issued before t.

- 3-day Forecast (twice daily since 2022-03): planetary Kp per 3-hour block for 3 UT days.
- 3-day Space Weather Predictions "daypre" (daily since 2013-12, issued ~22 UTC): middle-latitude K per block
  for the next 3 UT days. That is Fredericksburg K, not planetary Kp: close, but scored as its own baseline.
"""

from __future__ import annotations

import re
from datetime import UTC, datetime, timedelta
from pathlib import Path

import numpy as np
import pandas as pd

from .fetch import DATA

MONTHS = {m: i for i, m in enumerate(["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], 1)}
ISSUED = re.compile(r":Issued:\s+(\d{4}) (\w{3}) (\d{1,2}) (\d{4}) UTC")


def issued(text: str) -> datetime | None:
    m = ISSUED.search(text)
    if not m:
        return None
    y, mon, d, hm = m.groups()
    return datetime(int(y), MONTHS[mon], int(d), int(hm[:2]), int(hm[2:]), tzinfo=UTC)


def parse_3day(text: str) -> list[tuple[datetime, datetime, float]]:
    """(issued, block start, Kp) rows from a 3-day Forecast."""
    t0 = issued(text)
    m = re.search(r"NOAA Kp index breakdown (\w{3}) (\d{1,2})-\w{3} \d{1,2} (\d{4})", text)
    if not t0 or not m:
        return []
    day0 = datetime(int(m.group(3)), MONTHS[m.group(1)], int(m.group(2)), tzinfo=UTC)
    if day0.month == 12 and t0.month == 1:  # a forecast issued in early January for late December
        day0 = day0.replace(year=t0.year - 1)
    rows = []
    for line in text.splitlines():
        b = re.match(r"(\d{2})-\d{2}UT\s+(.*)", line.strip())
        if not b:
            continue
        vals = [float(v) for v in re.findall(r"(\d+(?:\.\d+)?)(?:\s*\(G\d\))?", b.group(2))]
        for i, v in enumerate(vals[:3]):
            rows.append((t0, day0 + timedelta(days=i, hours=int(b.group(1))), v))
    return rows


def parse_daypre(text: str) -> list[tuple[datetime, datetime, float]]:
    t0 = issued(text)
    m = re.search(r":Prediction_dates:\s+(\d{4}) (\w{3}) (\d{1,2})", text)
    if not t0 or not m:
        return []
    day0 = datetime(int(m.group(1)), MONTHS[m.group(2)], int(m.group(3)), tzinfo=UTC)
    rows = []
    for line in text.splitlines():
        b = re.match(r"Mid/(\d{2})-\d{2}UT\s+(.*)", line.strip())
        if b:
            for i, v in enumerate(b.group(2).split()[:3]):
                if v.lstrip("-").isdigit() and int(v) >= 0:
                    rows.append((t0, day0 + timedelta(days=i, hours=int(b.group(1))), float(v)))
    return rows


def load(kind: str, root: Path = DATA / "noaa") -> pd.DataFrame:
    parse, folder = (parse_3day, "3day") if kind == "3day" else (parse_daypre, "daypre")
    rows = []
    for f in sorted((root / folder).glob("*.txt")):
        rows += parse(f.read_text(errors="replace"))
    df = pd.DataFrame(rows, columns=["issued", "block", "k"])
    return df.drop_duplicates(["issued", "block"]).sort_values(["issued", "block"]).reset_index(drop=True)


def window_max(fc: pd.DataFrame, issue_times: pd.DatetimeIndex, a: int, b: int, max_age_h: float = 36) -> np.ndarray:
    """Largest predicted K over hours [t+a, t+b) from the latest forecast issued at or before t (NaN if none)."""
    H = 3600
    out = np.full(len(issue_times), np.nan)
    if not len(fc):
        return out
    iss = pd.DatetimeIndex(fc.issued).tz_convert(None).to_numpy().astype("datetime64[s]").astype(np.int64)
    blk = pd.DatetimeIndex(fc.block).tz_convert(None).to_numpy().astype("datetime64[s]").astype(np.int64)
    table = dict(zip(zip(iss.tolist(), blk.tolist()), fc.k.tolist()))
    issues = np.unique(iss)
    ts = issue_times.tz_convert(None).to_numpy().astype("datetime64[s]").astype(np.int64)
    pos = np.searchsorted(issues, ts, side="right") - 1
    for i, (t, p) in enumerate(zip(ts.tolist(), pos.tolist())):
        if p < 0 or t - issues[p] > max_age_h * H:
            continue
        it = int(issues[p])
        first, last = (t + a * H) // (3 * H) * 3 * H, (t + (b - 1) * H) // (3 * H) * 3 * H
        vals = [table.get((it, s)) for s in range(first, last + 1, 3 * H)]
        if all(v is not None for v in vals):
            out[i] = max(vals)
    return out

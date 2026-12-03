"""Polite, resumable downloads of everything the model learns from (all free, no keys).

  PYTHONPATH=engine .venv/bin/python -m auroraodds.fetch --phase all

Sizes (measured 2026-12-03): OMNI hourly 1998-2026 ~85 MB, GFZ Kp ~8 MB, NOAA forecast archive ~7,000 small
text files (~15 MB), Aurorasaurus sightings 8 MB. The 1-minute OMNI set (several GB) is NOT fetched.
"""

from __future__ import annotations

import argparse
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path

import requests

DATA = Path(__file__).resolve().parents[2] / "data"
UA = {"User-Agent": "aurora-odds/0.1 (non-commercial research; polite cache)"}
OMNI = "https://spdf.gsfc.nasa.gov/pub/data/omni/low_res_omni/omni2_{y}.dat"
KP = "https://kp.gfz.de/app/files/Kp_ap_since_1932.txt"
NCEI = "https://www.ngdc.noaa.gov/stp/space-weather/swpc-products/daily_reports"
SIGHTINGS = "https://zenodo.org/api/records/16783265/files/web_observations_2014-08-01_to_2025-08-02_cleaned.csv/content"

session = requests.Session()
session.headers.update(UA)


def get(url: str, dest: Path, *, refresh: bool = False, pause: float = 0.25) -> bool:
    """Download url to dest unless cached. Returns False on a 404 (archives have gaps)."""
    if dest.exists() and not refresh:
        return True
    dest.parent.mkdir(parents=True, exist_ok=True)
    for attempt in range(4):
        try:
            r = session.get(url, timeout=60)
            if r.status_code == 404:
                return False
            r.raise_for_status()
            tmp = dest.with_suffix(dest.suffix + ".part")
            tmp.write_bytes(r.content)
            tmp.rename(dest)
            time.sleep(pause)
            return True
        except requests.RequestException:
            time.sleep(2 ** attempt * 2)
    raise RuntimeError(f"failed after retries: {url}")


def omni(first: int = 1998, last: int | None = None) -> None:
    last = last or date.today().year
    for y in range(first, last + 1):
        # the current year keeps growing, so always refresh it
        get(OMNI.format(y=y), DATA / "omni" / f"omni2_{y}.dat", refresh=y >= date.today().year - 1)
        print("omni", y, flush=True)


def kp() -> None:
    get(KP, DATA / "kp" / "Kp_ap_since_1932.txt", refresh=True)


def sightings() -> None:
    get(SIGHTINGS, DATA / "sightings" / "aurorasaurus_web_2014_2025_cleaned.csv")


def noaa(first: date = date(2014, 6, 1), last: date | None = None, workers: int = 8) -> None:
    """3-day Space Weather Predictions (daypre, daily since 12/2013) and 3-day Forecasts (twice daily since 3/2022)."""
    last = last or date.today()
    jobs = []
    d = first
    while d <= last:
        ym, s = f"{d.year}/{d.month:02d}", d.strftime("%Y%m%d")
        jobs.append((f"{NCEI}/daypre/{ym}/{s}daypre.txt", DATA / "noaa" / "daypre" / f"{s}daypre.txt"))
        if d >= date(2022, 3, 1):
            for hhmm in ("0030", "1230"):
                f = f"{s}{hhmm}three_day_forecast.txt"
                jobs.append((f"{NCEI}/3day_forecast/{ym}/{f}", DATA / "noaa" / "3day" / f))
        d += timedelta(days=1)
    todo = [j for j in jobs if not j[1].exists() and not j[1].with_suffix(".missing").exists()]
    print(f"noaa: {len(jobs)} files, {len(todo)} to fetch", flush=True)

    def one(job):
        url, dest = job
        if not get(url, dest, pause=0.5):
            dest.with_suffix(".missing").parent.mkdir(parents=True, exist_ok=True)
            dest.with_suffix(".missing").touch()  # remember archive gaps so reruns stay cheap

    with ThreadPoolExecutor(workers) as ex:
        for i, _ in enumerate(ex.map(one, todo)):
            if i % 250 == 0:
                print(f"noaa {i}/{len(todo)}", flush=True)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--phase", choices=["omni", "kp", "noaa", "sightings", "all"], default="all")
    a = ap.parse_args()
    if a.phase in ("kp", "all"):
        kp()
    if a.phase in ("sightings", "all"):
        sightings()
    if a.phase in ("omni", "all"):
        omni()
    if a.phase in ("noaa", "all"):
        noaa()


if __name__ == "__main__":
    main()

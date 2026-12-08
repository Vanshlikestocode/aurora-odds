# Aurora Odds

**[Try it live](https://aurora-odds.vercel.app)**: no sign-up needed.

[![Aurora Odds home page](docs/images/home.jpg)](https://aurora-odds.vercel.app)

**Will you see the aurora from here tonight? Hour-by-hour odds that are real probabilities, scored in public.**

Type a town (or share your location) and get, for each of the next 12 hours, the chance of seeing the aurora:
the chance the aurora reaches your part of the sky, times darkness, times a clear sky. The night-side Earth shows the
live OVATION oval with your town pinned on it, and the page shows the mechanism live: the solar wind measured at
L1, the model's Kp forecast, and what that means for your sky.

What you can do on it:
- **Scrub through tonight** on the globe: the day/night line moves and our forecast aurora edge (where half of
  clear-sky observers see it) is drawn next to the common Kp-map view line.
- **Ask "what if Kp reached 7?"** and watch your odds and the lines move.
- **Find clearer skies within 150 km**: the same forecast at 32 points around you, best spots pinned on the globe.
- **Replay the May and October 2024 superstorms** hour by hour, with every Aurorasaurus report on the globe.
- **Add the best hours to your calendar** (an .ics file made in the browser) and **share a link** whose preview shows
  that place's odds.

## Why this exists

Aurora chasers, photographers and tour operators decide every evening whether to drive for hours. Today they read
NOAA's OVATION map and Kp, or apps whose "aurora score" is not a probability and is never checked against what
happened. Published verification found OVATION underpredicts visible aurora and loses skill in strong storms. Aurora
Odds publishes how often its numbers come true, including where it loses.

## How accurate it is

Every hour from 2015-01-01 to 2026-11-23 (104,262 hours) was forecast again by models trained only on earlier
years, then scored against GFZ Potsdam's Kp. Brier score, lower is better.

| Kp, next 12 h | Events | Aurora Odds | Kp-now climatology | Persistence | NOAA 3-day, recalibrated (ours, same hours 2022-26) |
|---|---|---|---|---|---|
| 3+ | 50,874 | 0.1366 | 0.1742 | 0.2888 | 0.2203 (0.1416) |
| 5+ (G1) | 9,374 | 0.0498 | 0.0625 | 0.0770 | 0.1084 (0.0697) |
| 7+ (G3) | 951 | 0.0060 | 0.0074 | 0.0082 | 0.0195 (0.0143) |

It beats every baseline at every threshold (Kp 2-8) and horizon (3, 6, 12 h). Calibration for Kp 5+ in 12 h:
when it said ~35% it happened 30%; ~55% -> 56%; ~85% -> 90%. "Recalibrated" NOAA maps its forecast Kp to how
often that came true, learned from every other year (later ones included, which favours NOAA). NOAA's forecasters
also issue watches and alerts that are not scored here.

**Did people actually see it?** 7,222 Aurorasaurus reports from 2024-25 (dark sky; non-sightings only when the
observer said the sky was clear), each forecast before it was made, with a visibility model fitted on pre-2024
reports:

| Forecast made | Aurora Odds | NOAA Kp + common view line | NOAA Kp + our visibility | Kp now | Always the average |
|---|---|---|---|---|---|
| 1 h before | **0.164** | 0.449 | 0.217 | 0.182 | 0.194 |
| 4 h before | 0.207 | 0.457 | 0.223 | 0.227 | **0.194** |
| 7 h before | 0.284 | 0.462 | 0.227 | 0.298 | **0.194** |

The unflattering part: 4-7 hours ahead in the 2024 superstorms, our L1-based model loses to NOAA's Kp forecast
read through our own visibility curve and even to "always the average". The model only sees a storm once it reaches
L1, under an hour ahead; NOAA sees coronal mass ejections leave the Sun. The published forecast mixes in NOAA's
3-day forecast with weights learned per NOAA level (it counts for up to ~90% when NOAA forecasts a big storm), but
the weights learned from 2022-23 were zero, so the blend could not help in the 2024 test.

The common "view line" (aurora reaches magnetic latitude 66.5 - 2.05 Kp) sits ~7° poleward of where half of the
observers actually saw it, which is the gap the visibility model closes.

## How it works

`engine/auroraodds/` (Python, numpy/scipy/pandas):

| Module | What it does |
|---|---|
| `fetch.py` | Polite, cached downloads: OMNI hourly 1998-2026 (~85 MB), GFZ Kp, NOAA's archived forecasts (NCEI), Aurorasaurus reports |
| `data.py` | Hourly solar wind (Newell coupling, Bz, speed, density, pressure) and Kp history -> 26 features; targets are the highest Kp in 6 windows |
| `model.py` | An ensemble of 4 small neural networks; each predicts the full distribution of the highest Kp per window (interval-censored logistic, learned spread) |
| `train.py` | Rolling yearly retraining for the backtest; the shipped model |
| `blend.py` | Mixture with NOAA's 3-day Kp forecast, weights per window and NOAA level |
| `visibility.py` | AACGM magnetic coordinates; a visibility boundary moving with Kp, magnetic local time and moonlight, fitted to citizen reports with a report-noise term |
| `backtest.py` | The scorecard |
| `replay.py` | The 2024 storm replays: our forecast an hour ahead, NOAA's, measured Kp, and the reports, per hour |
| `live.py`, `score.py` | Live L1 data -> the same features; the hourly live log and its scoring (`.github/workflows/live.yml`) |

`web/` (Next.js 16, Tailwind 4, ECharts, anime.js): `src/lib/{live,model,blend,odds,astro,geomag}.ts` port the
engine; `parity.test.ts` checks every feature, distribution and almanac number against Python on a frozen live
snapshot. `/api/now` fetches the NOAA and GFZ feeds once per 5 minutes; your location goes only to Open-Meteo.

## Run it

```bash
python3.14 -m venv .venv && .venv/bin/pip install numpy scipy pandas requests aacgmv2 pytest ruff playwright
PYTHONPATH=engine .venv/bin/python -m auroraodds.fetch --phase all
PYTHONPATH=engine .venv/bin/python -m auroraodds.train rolling && PYTHONPATH=engine .venv/bin/python -m auroraodds.train final
PYTHONPATH=engine .venv/bin/python -m auroraodds.visibility grid && PYTHONPATH=engine .venv/bin/python -m auroraodds.visibility export
PYTHONPATH=engine .venv/bin/python -m auroraodds.backtest
PYTHONPATH=engine .venv/bin/python -m auroraodds.replay
cd web && npm install && npm run dev
```

Checks: `pytest`, `ruff check engine tests`, `cd web && npm run lint && npm test && npm run build`, then
`python tests/e2e/journey.py --web http://localhost:3801` against `next start -p 3801` (add `--no-live-log` until the
GitHub repo exists, since the live log is read from it).

## Data and limits

NOAA SWPC real-time solar wind, OVATION and forecasts (US public domain); GFZ Kp (CC BY 4.0); NASA OMNIWeb; Aurorasaurus
(CC0); Open-Meteo (CC BY 4.0); NASA Black Marble and Blue Marble imagery. Limits: Kp is a 3-hour planetary index, so
a local 20-minute substorm can be missed; cloud is Open-Meteo's forecast, not verified by us; citizen reports favour
sightings, so the visibility odds may run high on quiet nights at mid latitudes; 1-minute OMNI (a few GB) was not used.

## Licence

MIT

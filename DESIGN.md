# Aurora Odds design

Process: `~/.claude/design-ops/DESIGN_RULEBOOK.md` (Gates 1-4), skills `product-art-direction` and
`intelligent-design-system`. Assumptions are marked (A).

## Brief: the 10 questions

1. **What is it?** "Will I see the aurora from here tonight, and when should I go out?" One number per hour
   for the next 12 hours, a real probability, with the reasons behind it and its track record.
2. **Who uses it?** Aurora chasers and photographers deciding around dusk whether to drive for hours,
   usually on a phone, often already outside in the dark and cold. Tour operators in Tromsø, Rovaniemi,
   Fairbanks, Yellowknife and Reykjavík checking a laptop in the afternoon and a phone at night (A). Daily in
   season; obsessively during storms.
3. **Industry?** Space weather and night-sky photography. People already trust NOAA SWPC's G-scale and Kp, the
   OVATION oval map, all-sky camera keograms, magnetometer traces, and photographer planners (PhotoPills)
   with their almanac of twilight and moon times. They distrust "aurora score 7/10" apps that never say how
   often they were right.
4. **Personality?** Calm, precise, honest about doubt, quietly beautiful like the subject. It must **not** feel
   like a hype push-notification app, a crypto dashboard, or a sci-fi HUD.
5. **Colour system?** Taken from the physics and the photograph, not from a UI kit (table below): the polar
   night sky; the oxygen 557.7 nm green line for aurora odds; the oxygen 630.0 nm red line for strong storms
   (red aurora only appears in big storms, so red means G3+); the nitrogen 427.8 nm violet for the solar wind
   and L1 instruments; sodium-lamp amber (589 nm, the city lights on the night-side Earth) for **you** and your
   place. A red **night-vision mode** swaps every token to deep red on black, like an astronomer's red torch,
   so the screen does not ruin dark adaptation outside.
6. **Typography?** Schibsted Grotesk (a grotesk drawn for Norwegian newspapers: Nordic, legible at night,
   tabular figures) for all UI and display; IBM Plex Mono only for live instrument readouts (nT, km/s,
   timestamps, counters). Scale ratio 1.25, weights 400/500/700.
7. **References?**
   - NASA Black Marble and ISS night photographs of the aurora over city lights: the canvas itself, the oval
     seen from orbit, sodium lights as the human scale.
   - All-sky camera keograms (time vs latitude strips): the hour-by-hour odds strip borrows their layout,
     time running left to right, latitude/visibility stacked.
   - Magnetometer chart recorders (Tromsø, Kiruna stack plots): thin traces, tiny labels, one baseline; the
     L1 solar-wind traces are drawn this way.
   - Almanacs and PhotoPills' night planner: sunset, nautical/astronomical twilight and moon bands as
     horizontal tracks.
   - NOAA SWPC's G1-G5 scale: users already read it, so we show Kp and G levels in their own codes.
8. **Components?** Earth canvas with oval and pin (signature); place search (Open-Meteo geocoding) and
   "use my location"; odds callout pinned to the place; 12-hour odds strip with darkness, cloud and moon
   tracks; Kp distribution as pill bars in tracks; L1 traces; mechanism pipeline with live counters;
   calibration chart; Brier table; storm case timelines; live scoring log; status chips (live, stale, offline);
   night-vision toggle. States: loading, live, stale feed, feed down, location denied, polar day (never dark),
   midnight sun, southern hemisphere, no darkness in window.
9. **How is information organised?** One home screen that answers the question, then explains it, then proves
   it: (1) the Earth with your odds pinned on it; (2) tonight hour by hour; (3) how the number was made, live;
   (4) how often we were right (teaser) linking to `/scorecard`, a reading page with the full backtest and the
   live nightly log.
10. **What makes it different?** The night side of the real Earth, rendered from NASA's Black Marble with the
    live OVATION oval drawn as light, your town pinned on it with an honest probability and a line saying how
    often that number has come true.

## Mode per surface

| Surface | Mode | Why |
|---|---|---|
| Home, first viewport | Experience | The live Earth and your odds are the product; chrome recedes |
| Home, below the fold | Operate | Hour strip and mechanism: scan, compare, decide when to go out |
| `/scorecard` | Read | Trust is earned by reading the evidence, losses included |

## Directions considered

| Direction | Palette source, type, signature | Verdict |
|---|---|---|
| **Emission lines** (chosen) | Polar night + the real emission-line colours + sodium amber for you; Schibsted Grotesk + Plex Mono; live Black Marble Earth with oval and pin | Fits the subject physically and the use: dark UI keeps night vision; colours carry physical meaning |
| Almanac paper | Printed ephemeris paper, ink, one green; tables first | Rejected: a white screen at night ruins dark adaptation, the exact moment it is used |
| Chart recorder | Magnetometer paper rolls, pen traces | Rejected: reads as a lab instrument, not a go/no-go decision; kept only for the L1 traces |

Review against the brief: "would I produce this for any similar product?" The dark base alone would be
generic; what makes it ours is that each hue is a spectral line with one meaning, the canvas is real imagery
with live data drawn into it, and the red night mode exists for a functional reason. Stintcast (paper, hi-vis
yellow, timing-screen black) shares nothing with it.

## Signature

The live night-side Earth: an orthographic globe centred between your town and the magnetic pole, NASA Black
Marble city lights on the night side, a dimmed Blue Marble day side behind the terminator, OVATION's oval
drawn as green light (red where it is strong), your place pinned in sodium amber with a leader line to the
callout "Tromsø · 64% by 01:00". It lives in the first viewport of the home page only.

Imagery licences: NASA Black Marble 2016 and Blue Marble Next Generation (NASA Earth Observatory, not
copyrighted, credit "NASA Earth Observatory"). OVATION, RTSW and Kp from NOAA SWPC (US public domain).

## Tokens

Single source: `web/src/app/globals.css` (`@theme`). Night vision overrides the same names under
`[data-vision="red"]`.

| Role | Hex | Meaning / rule |
|---|---|---|
| `bg` polar night | `#05080f` | page |
| `surface` | `#0b111c` | panels off imagery |
| `raised` | `#131b29` | inputs, hover rows |
| `line` | `#243044` | 1px rules |
| `fg` snow | `#e8eef4` | text |
| `muted` | `#a6b3c4` | secondary text |
| `faint` | `#8593a6` | tertiary text, axis labels (passes 4.5 on surface) |
| `aurora` O 557.7 nm | `#7df09b` | odds, probability, "aurora reaches you"; never decoration |
| `aurora-fg` | `#03140a` | text on aurora |
| `storm` O 630.0 nm | `#ff6a55` | G3+ storm, Kp >= 7, failures; never decoration |
| `wind` N2+ 427.8 nm | `#a79bff` | solar wind, L1, model inputs |
| `you` sodium 589 nm | `#f6b35e` | your place, your threshold line, NOAA in charts |
| `cloud` | `#9aa7b8` | cloud track, baselines in charts |
| `dark` | `#2a3566` | darkness track (astronomical night) |
| `focus` | `#cfe6ff` | focus ring |

Chart set (ordered for adjacent difference): model `aurora`, NOAA `you`, persistence `cloud`, climatology
`wind`, storm `storm`. Calibration diagonal in `faint`, dashed. Charts never rely on colour alone: series
are also labelled at their line ends and differ in dash/marker.

Panels over the Earth imagery: `rgba(5,8,15,0.72)` with 1px `line` border and a 12px backdrop blur. Text on
them is checked against the panel colour composited over the brightest imagery (city lights), worst case.

Scales: type 0.75/0.875/1/1.25/1.563/1.953/2.441/3.052 rem; spacing 4/8/12/16/24/32/48/64/96; radii 6 (inputs,
chips), 12 (panels), 20 (floating callouts on the canvas); motion 120/200/320 ms, ease-out
`cubic-bezier(0.16,1,0.3,1)`.

Contrast results (`intelligent-design-system/scripts/contrast.py`, 2026-12-03):

| Pair | Night | Night vision (red) |
|---|---|---|
| fg on bg / surface | 17.14 / 16.17 | 7.52 / 7.33 |
| muted on surface / raised | 8.88 / 8.11 | 5.50 / 5.24 (on glass) |
| faint on surface / raised | 6.05 / 5.53 | 5.03 / 4.85 |
| aurora on bg; aurora-fg on aurora | 14.13; 13.36 | 7.52; 7.52 |
| storm, wind, you, cloud on surface | 6.70, 7.90, 10.37, 7.73 | n/a (all red shades, above 4.5) |
| edge (control border, UI 3:1) | 3.69 | 3.13 |
| focus ring on bg (UI 3:1) | 15.66 | 10.47 |
| On glass over pure white city lights (worst case, glass at 80%) | fg 9.88, muted 5.42, aurora 8.14, you 6.34, wind 4.82 | fg 6.99 |

Fails fixed by moving lightness: edge #4a5a72 -> #5d6f89; glass 74% -> 80%; red faint #c94a3f -> #d65245;
red edge #6e1a1a -> #a33a30. Rule from the worst case: `faint` and `storm` are never used as text on glass
(storm passes there only as a UI mark, 4.09:1). Tabular figures apply only to tables and `.readout`, because in
Schibsted Grotesk `tnum` also widens commas and colons in prose.

## Screens

### Home `/`
```
+--------------------------------------------------------------+
| Aurora Odds          [Search a town______] [Use my location] |
|                                                [Night vision] |
|              .-~~~~~~~-.   (Earth canvas, full bleed)          |
|           .' green oval '.                                     |
|          /   ~~~~~~~~~    \      +-------------------------+  |
|         |  * Tromso ------------| Tromso, 64% by 01:00     |  |
|          \                /      | Kp needed 3, clouds 20%  |  |
|           '-.__________.-'       | When we say 60%: 58%     |  |
|  L1 live: Bz -6.2 nT  612 km/s   +-------------------------+  |
+--------------------------------------------------------------+
| Tonight, hour by hour (strip: odds / dark / cloud / moon)     |
| How the number is made: L1 -> model -> your sky -> odds       |
| How often we are right  (calibration teaser)   -> scorecard  |
+--------------------------------------------------------------+
```
First: your odds on the Earth. Second: the best hour. Third: why (mechanism) and trust (calibration).

### Scorecard `/scorecard`
Headline numbers vs NOAA and persistence, calibration curves per threshold, Brier table by horizon and
threshold, May 2024 and October 2024 storm timelines, the sightings test (did people actually see it), the
live nightly log, methods and limits. Measure 70ch for prose.

## Motion

- Globe: rotates once to centre on a newly chosen place (320 ms per 30 degrees, ease-out), never idles.
- The oval brightens in step with the live hemispheric power, re-drawn when new OVATION data lands.
- Mechanism: when the page loads, the pipeline fills left to right in the real order of the computation
  (L1 samples counted, features computed, Kp distribution bars grow, odds count up). Runs once per data update.
- Odds numbers count up on change. Calibration curves draw in once when scrolled into view.
- `prefers-reduced-motion`: every animation is replaced by its end state.

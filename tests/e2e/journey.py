"""Browser journey through a build (local `next start` or the live site): live odds for the default town, search a
town, a southern-hemisphere pick, night vision, tap the globe, then the scorecard. At 375/768/1280/1440 px.

  cd web && npm run build && npx next start -p 3801 &
  .venv/bin/python tests/e2e/journey.py --web http://localhost:3801

Uses installed Google Chrome. Fails on any console error, failed request or horizontal overflow.
"""

from __future__ import annotations

import argparse
import re
import time
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

errors: list[str] = []

# visible text past the right edge that a page-level overflow clip would hide (scrollers are fine)
CLIPPED = """() => { const W = innerWidth, out = [];
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect(); if (r.width === 0 || r.right <= W + 1 || !el.childNodes.length) continue;
    if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
    let a = el.parentElement, ok = false;
    while (a && a !== document.body) { const o = getComputedStyle(a).overflowX;
      if (o === 'auto' || o === 'scroll' || o === 'hidden') { ok = true; break; } a = a.parentElement; }
    if (!ok && getComputedStyle(el).visibility !== 'hidden') out.push(el.tagName + ': ' + el.textContent.trim().slice(0, 50)); }
  return out.slice(0, 6); }"""


def step(name: str, t0: float) -> None:
    print(f"  ok  {name} ({time.time() - t0:.1f}s)", flush=True)


def no_overflow(page, width: int) -> None:
    sw = page.evaluate("document.documentElement.scrollWidth")
    assert sw <= width + 1, f"horizontal overflow at {width}px: scrollWidth {sw}"
    clipped = page.evaluate(CLIPPED)
    assert not clipped, f"content cut off at {width}px: {clipped}"


def odds_text(page) -> str:
    return page.locator("[aria-live=polite]").filter(has_text="best chance").or_(page.locator("[aria-live=polite]").filter(has_text="Too light")).first.inner_text()


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--web", default="http://localhost:3801")
    ap.add_argument("--no-live-log", action="store_true", help="allow the live-log 404 until the GitHub repo exists")
    a = ap.parse_args()
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, channel="chrome")
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.on("console", lambda m: m.type == "error" and errors.append(m.text[:200]))
        page.on("pageerror", lambda e: errors.append(str(e)[:200]))
        page.on("requestfailed", lambda r: r.failure != "net::ERR_ABORTED" and errors.append(f"request failed: {r.url} {r.failure}"))

        t = time.time()
        page.goto(a.web, wait_until="load")
        expect(page.get_by_text("Aurora Odds").first).to_be_visible()
        expect(page.get_by_text(re.compile(r"best chance|Too light"))).to_be_visible(timeout=60_000)
        expect(page.get_by_role("img", name=re.compile("Night-side Earth"))).to_be_visible()
        expect(page.get_by_role("table")).to_be_visible()
        cells = page.get_by_role("table").locator("thead th[scope=col]")
        assert cells.count() == 12, f"expected 12 hours, got {cells.count()}"
        expect(page.get_by_text("1. The solar wind at L1")).to_be_visible()
        expect(page.get_by_text(re.compile(r"last sample \d+"))).to_be_visible()
        before = odds_text(page)
        step(f"landing: live odds for Tromsø ({before.splitlines()[1][:40]}), 12-hour strip, mechanism", t)

        t = time.time()
        box = page.get_by_role("combobox")
        box.fill("Fairbanks")
        expect(page.get_by_role("option").first).to_be_visible(timeout=20_000)
        page.get_by_role("option", name=re.compile("Fairbanks.*Alaska|Alaska.*Fairbanks|Fairbanks")).first.click()
        expect(page.locator("[aria-live=polite]").get_by_text(re.compile("^Fairbanks"))).to_be_visible()
        expect(page.get_by_text(re.compile(r"best chance|Too light"))).to_be_visible(timeout=30_000)
        assert "lat=64.8" in page.url, page.url
        step("search: Fairbanks found, odds recomputed, URL shareable", t)

        t = time.time()
        page.get_by_role("button", name="Queenstown").click()
        expect(page.locator("[aria-live=polite]").get_by_text(re.compile("^Queenstown"))).to_be_visible()
        expect(page.get_by_text(re.compile(r"best chance|Too light"))).to_be_visible(timeout=30_000)
        step("southern hemisphere: Queenstown", t)

        t = time.time()
        page.get_by_role("button", name=re.compile("Night vision")).click()
        assert page.evaluate("document.documentElement.dataset.vision") == "red"
        bg = page.evaluate("getComputedStyle(document.body).backgroundColor")
        assert bg == "rgb(0, 0, 0)", bg
        page.get_by_role("button", name=re.compile("Night vision")).click()
        assert page.evaluate("document.documentElement.dataset.vision") == "night"
        step("night vision on and off", t)

        t = time.time()
        page.get_by_role("button", name="Fairbanks").click()
        expect(page.get_by_text(re.compile(r"best chance|Too light"))).to_be_visible(timeout=30_000)
        scrub = page.get_by_role("slider").first
        label = page.get_by_text("Time on the globe").locator("xpath=..")
        before_t = label.inner_text()
        scrub.focus()
        page.keyboard.press("ArrowRight")
        page.keyboard.press("ArrowRight")
        expect(label).not_to_have_text(before_t)
        expect(page.get_by_text(re.compile("the lines show our forecast for this hour"))).to_be_visible()
        page.get_by_role("button", name=re.compile(r"^Show .* on the globe$")).first.click()
        expect(page.get_by_text(re.compile("live OVATION oval"))).to_be_visible()
        step("time scrubber: slider and hour strip move the globe", t)

        t = time.time()
        whatif = page.get_by_role("slider").nth(1)
        whatif.focus()
        page.keyboard.press("End")
        expect(page.get_by_text(re.compile(r"At \d\d:\d\d: aurora in your sky if clear"))).to_be_visible()
        expect(page.get_by_text(re.compile(r"Our edge at Kp 9"))).to_be_visible()
        page.get_by_role("button", name="Back to the forecast").click()
        expect(page.get_by_text("off", exact=True)).to_be_visible()
        step("what-if Kp: odds and lines follow, then back", t)

        t = time.time()
        with page.expect_download() as dl:
            page.get_by_role("button", name="Add the best hours to my calendar").click()
        ics = Path(dl.value.path()).read_text()
        assert ics.startswith("BEGIN:VCALENDAR") and "DTSTART:" in ics and "Aurora watch" in ics, ics[:200]
        step("calendar: .ics with the best window", t)

        t = time.time()
        page.get_by_role("button", name=re.compile("Find clearer skies")).click()
        expect(page.get_by_text(re.compile(r"Nowhere within 150 km|Straight-line distance|did not answer"))).to_be_visible(timeout=30_000)
        better = page.get_by_role("button", name=re.compile(r"Check the forecast there"))
        if better.count():
            better.first.click()
            expect(page.locator("[aria-live=polite]").get_by_text(re.compile(r"^\d+ km [NESW]+ of "))).to_be_visible()
            step("drive finder: better spot found and opened", t)
        else:
            step("drive finder: nothing better nearby tonight (message shown)", t)

        t = time.time()
        rep = page.get_by_role("heading", name="Replay a superstorm")
        rep.scroll_into_view_if_needed()
        expect(page.get_by_text(re.compile(r"\d+ reports saw the aurora this hour"))).to_be_visible(timeout=20_000)
        page.get_by_role("tab", name="10-11 October 2024").click()
        expect(page.get_by_text(re.compile(r"^\d\d Oct \d\d:\d\d UTC$"))).to_be_visible()
        page.get_by_role("button", name="Play the storm").click()
        page.wait_for_timeout(2000)
        page.get_by_role("button", name="Pause the storm").click()
        step("storm replay: October tab, play and pause", t)

        t = time.time()
        page.evaluate("window.scrollTo(0, 0)")
        page.mouse.click(720, 420)  # the globe's centre
        expect(page.locator("[aria-live=polite]").get_by_text(re.compile(r"^\d+\.\d°[NS] \d+\.\d°[EW]"))).to_be_visible(timeout=10_000)
        step("tap the globe: picked a spot", t)

        for w, h in ((1440, 900), (1280, 800), (768, 1024), (375, 812)):
            page.set_viewport_size({"width": w, "height": h})
            page.wait_for_timeout(400)
            no_overflow(page, w)
        page.set_viewport_size({"width": 1440, "height": 900})
        step("no overflow at 1440/1280/768/375", t)

        t = time.time()
        page.get_by_role("link", name="Read the scorecard").click()
        page.wait_for_url(re.compile(r"/scorecard$"))
        expect(page.get_by_role("heading", name="How often we are right")).to_be_visible()
        expect(page.get_by_text("Aurora Odds").nth(1)).to_be_visible()
        page.get_by_role("tab", name="Kp 7+").click()
        expect(page.get_by_role("img", name="Calibration for Kp 7 or more in the next 12 hours")).to_be_visible()
        expect(page.get_by_text(re.compile("10-11 May 2024"))).to_be_visible()
        expect(page.get_by_role("heading", name="Did people actually see it?")).to_be_visible()
        expect(page.get_by_role("heading", name=re.compile("Live, every night"))).to_be_visible()
        for w, h in ((1440, 900), (375, 812)):
            page.set_viewport_size({"width": w, "height": h})
            page.wait_for_timeout(400)
            no_overflow(page, w)
        step("scorecard: tables, calibration tabs, storms, sightings, live log; no overflow", t)

        t = time.time()
        page.goto(a.web + "/operators", wait_until="load")
        expect(page.get_by_role("heading", name=re.compile("Tell your guests"))).to_be_visible()
        page.get_by_role("button", name="Rovaniemi").click()
        frame = page.frame_locator("iframe[title^='Widget preview']")
        expect(frame.get_by_text(re.compile(r"Aurora tonight · Rovaniemi"))).to_be_visible(timeout=30_000)
        expect(frame.get_by_text(re.compile(r"^(Go|Maybe|No-go|Too light)$"))).to_be_visible()
        expect(page.get_by_text(re.compile(r"This sky needs Kp \d or more"))).to_be_visible(timeout=30_000)
        embed = page.locator("code").first.inner_text()
        assert embed.startswith("<iframe src=") and "/widget?lat=66.500" in embed, embed
        expect(page.get_by_text("$49")).to_be_visible()
        go = page.request.get(a.web + "/api/go?lat=66.5&lon=25.73&name=Rovaniemi")
        assert go.ok and go.json()["verdict"] in ("go", "maybe", "no", "light") and go.headers["access-control-allow-origin"] == "*"
        feed = page.request.get(a.web + "/feed?lat=66.5&lon=25.73&name=Rovaniemi&min=35")
        assert feed.ok and feed.headers["content-type"].startswith("application/rss+xml") and "<channel>" in feed.text()
        assert page.request.get(a.web + "/api/go?lat=999&lon=0").status == 400
        for w, h in ((1440, 900), (375, 812)):
            page.set_viewport_size({"width": w, "height": h})
            page.wait_for_timeout(400)
            no_overflow(page, w)
        page.set_viewport_size({"width": 1440, "height": 900})
        step("operators: widget preview, track record, embed code, JSON, RSS, pricing; no overflow", t)

        t = time.time()
        r = page.request.get(a.web + "/og?lat=64.84&lon=-147.72&name=Fairbanks")
        assert r.ok and r.headers["content-type"] == "image/png" and len(r.body()) > 10_000, (r.status, r.headers)
        html = page.request.get(a.web + "/?lat=64.84&lon=-147.72&name=Fairbanks").text()
        assert 'property="og:image"' in html and "/og?lat=64.84" in html
        step("link preview: per-place og:image renders", t)

        t = time.time()
        rm = browser.new_page(viewport={"width": 375, "height": 812}, reduced_motion="reduce")
        rm.on("pageerror", lambda e: errors.append(str(e)[:200]))
        rm.goto(a.web, wait_until="load")
        expect(rm.get_by_text(re.compile(r"best chance|Too light"))).to_be_visible(timeout=60_000)
        step("reduced motion: loads, odds shown", t)

        browser.close()
    if a.no_live_log:  # before the GitHub repo exists the live log 404s; everything else must be clean
        errors[:] = [e for e in errors if "404" not in e]
    assert not errors, "browser errors:\n" + "\n".join(errors)
    print("journey passed")


if __name__ == "__main__":
    main()

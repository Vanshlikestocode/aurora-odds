import numpy as np
import pandas as pd
from auroraodds import astro, visibility
from auroraodds.data import HEAD_NAMES, features, newell, targets
from auroraodds.live import hourly_live, known_kp, minute_frame


def kp_series(n_blocks=400, seed=0):
    rng = np.random.default_rng(seed)
    idx = pd.date_range("2020-01-01", periods=n_blocks, freq="3h", tz="UTC")
    return pd.Series(np.round(rng.uniform(0, 9, n_blocks) * 3) / 3, index=idx)


def test_targets_are_the_max_over_the_window():
    kp = kp_series()
    idx = pd.date_range(kp.index[0], kp.index[-1], freq="h")
    h = pd.DataFrame({"kp_hour": kp.reindex(idx, method="ffill")}, index=idx)
    y = targets(h)
    t = idx[100]
    assert y.loc[t, "y0_3"] == h.kp_hour.loc[t:t + pd.Timedelta(hours=2)].max()
    assert y.loc[t, "y3_6"] == h.kp_hour.loc[t + pd.Timedelta(hours=3):t + pd.Timedelta(hours=5)].max()
    assert y.loc[t, "y0_12"] == h.kp_hour.loc[t:t + pd.Timedelta(hours=11)].max()
    assert y[list(HEAD_NAMES)].iloc[-1].isna().all()  # no window past the data


def test_features_only_use_the_past():
    kp = kp_series()
    idx = pd.date_range(kp.index[0], kp.index[-1], freq="h")
    rng = np.random.default_rng(1)
    h = pd.DataFrame({c: rng.normal(5, 1, len(idx)) for c in ("b", "by", "bz", "n", "v", "p")}, index=idx)
    h["v"] = 400 + 50 * rng.random(len(idx))
    h["nc"] = newell(h.v, h.by, h.bz)
    h["kp_hour"] = kp.reindex(idx, method="ffill")
    f1 = features(h, kp)
    h2 = h.copy()
    t = idx[700]
    h2.loc[t:, ["bz", "v", "nc"]] = -999  # the future changes...
    kp2 = kp.copy()
    kp2[kp2.index >= t - pd.Timedelta(hours=2)] = 9
    f2 = features(h2, kp2)
    pd.testing.assert_series_equal(f1.loc[t], f2.loc[t])  # ...features at t do not


def test_newell_is_zero_for_northward_field():
    assert newell(400, 0.0, 5.0) == 0
    assert newell(400, 0.0, -5.0) > newell(400, 0.0, -2.0) > 0


def test_live_shift_dedupe_and_gap_rules():
    t0 = pd.Timestamp("2026-12-03 10:00", tz="UTC")
    mins = pd.date_range(t0, periods=180, freq="min")
    mag = [{"time_tag": m.strftime("%Y-%m-%dT%H:%M:%S"), "active": True, "bt": 5, "by_gsm": 1, "bz_gsm": -3} for m in mins]
    wind = [{"time_tag": m.strftime("%Y-%m-%dT%H:%M:%S"), "active": True, "proton_speed": 470, "proton_density": 4} for m in mins]
    wind.append({**wind[5], "proton_speed": 9999})  # a duplicate later in the feed is ignored
    df = minute_frame(mag, wind)
    assert len(df) == 180 and df.v.max() == 470
    hours, t = hourly_live(df)
    # 1.41e6 km at 470 km/s = 50 min: data ending 12:59 at L1 reaches Earth at 13:49
    assert t == pd.Timestamp("2026-12-03 13:00", tz="UTC")
    assert hours.index[-1] == pd.Timestamp("2026-12-03 12:00", tz="UTC")
    assert np.isnan(hours.loc[pd.Timestamp("2026-12-03 10:00", tz="UTC")].v)  # only 10 shifted minutes: a gap
    assert abs(hours.p.iloc[-1] - 2e-6 * 4 * 470**2) < 1e-9


def test_known_kp_drops_blocks_still_running():
    now = pd.Timestamp("2026-12-03 13:30", tz="UTC").timestamp()
    s = known_kp([["2026-12-03T09:00:00Z", 2.0], ["2026-12-03T12:00:00Z", 3.0], ["2026-12-03T06:00:00Z", None]], now)
    assert list(s.values) == [2.0]


def test_visibility_is_monotone_and_boundary_moves_equatorward():
    th = visibility.START.copy()
    p = visibility.p_true(th, np.array([50, 55, 60]), 5, 0, 0)
    assert np.all(np.diff(p) > 0)
    assert visibility.p_true(th, 55, 7, 0, 0) > visibility.p_true(th, 55, 3, 0, 0)
    assert visibility.boundary(th, 9) < visibility.boundary(th, 3)
    assert visibility.p_true(th, 55, 5, 0, 1) < visibility.p_true(th, 55, 5, 0, 0)  # moonlight hurts


def test_grid_lookup_matches_grid_nodes():
    g = {"step": 2.0, "lat0": -90, "lon0": -180, "nlat": 91, "nlon": 181,
         "mlat": [float(i) for i in range(91 * 181)], "mlon": [10.0] * (91 * 181)}
    mlat, mlon = visibility.lookup(g, -90 + 2 * 10, -180 + 2 * 7)
    assert abs(mlat - (10 * 181 + 7)) < 1e-9 and abs(mlon - 10) < 1e-9


def test_almanac_sanity():
    # Tromso, midsummer noon: sun ~44 deg; the same place at midwinter noon: below the horizon
    assert abs(astro.sun_altitude(pd.Timestamp("2025-06-21 10:45", tz="UTC").timestamp(), 69.65, 18.96) - 43.8) < 0.5
    assert astro.sun_altitude(pd.Timestamp("2025-12-21 10:45", tz="UTC").timestamp(), 69.65, 18.96) < 0
    assert astro.darkness(-20) == 1 and astro.darkness(0) == 0

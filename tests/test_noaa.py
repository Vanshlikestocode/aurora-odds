from datetime import UTC, datetime

import pandas as pd
from auroraodds.noaa import parse_3day, parse_daypre, window_max

THREE_DAY = """:Product: 05100030three_day_forecast.txt
:Issued: 2024 May 10 0030 UTC
NOAA Kp index breakdown May 10-May 12 2024

             May 10       May 11       May 12
00-03UT       3.33         5.33 (G1)    4.67 (G1)
03-06UT       3.67         7.00 (G3)    5.67 (G2)
06-09UT       3.67         8.33 (G4)    4.67 (G1)
09-12UT       3.00         6.67 (G3)    4.00
12-15UT       2.67         5.67 (G2)    3.67
15-18UT       3.67         5.00 (G1)    2.67
18-21UT       4.33         4.67 (G1)    2.67
21-00UT       5.33 (G1)    4.33         3.67
"""

DAYPRE = """:Product: 3-day Space Weather Predictions daypre.txt
:Issued: 2026 Jan 01 2200 UTC
:Prediction_dates:   2026 Jan 02   2026 Jan 03   2026 Jan 04
:Pred_Mid_k:
Mid/00-03UT               3             5             3
Mid/21-00UT               4             4             3
:Pred_High_k:
High/00-03UT              3             4             3
"""



def test_three_day_breakdown_with_g_labels():
    rows = parse_3day(THREE_DAY)
    assert len(rows) == 24
    d = {(r[1]): r[2] for r in rows}
    assert d[datetime(2024, 5, 11, 6, tzinfo=UTC)] == 8.33
    assert d[datetime(2024, 5, 10, 21, tzinfo=UTC)] == 5.33
    assert d[datetime(2024, 5, 12, 9, tzinfo=UTC)] == 4.0
    assert rows[0][0] == datetime(2024, 5, 10, 0, 30, tzinfo=UTC)


def test_daypre_reads_mid_latitude_only():
    rows = parse_daypre(DAYPRE)
    assert len(rows) == 6
    assert (datetime(2026, 1, 3, 0, tzinfo=UTC), 5.0) in [(r[1], r[2]) for r in rows]


def test_window_max_uses_only_forecasts_issued_before_t():
    fc = pd.DataFrame(parse_3day(THREE_DAY), columns=["issued", "block", "k"])
    t = pd.DatetimeIndex([pd.Timestamp("2024-05-10 00:00", tz="UTC"), pd.Timestamp("2024-05-10 22:00", tz="UTC")])
    out = window_max(fc, t, 0, 5)
    assert pd.isna(out[0])  # issued 00:30, after t
    assert out[1] == 5.33  # hours 22:00-02:00 -> blocks 21 (5.33) and 00 (5.33)

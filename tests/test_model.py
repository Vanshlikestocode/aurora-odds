import numpy as np
from auroraodds.model import Forecaster, Net, interval, nll_and_grad


def test_gradient_matches_finite_differences():
    rng = np.random.default_rng(0)
    out = rng.normal(0, 1, (6, 6))
    out[:, 0::2] += 3
    y = np.array([[0, 2.333, 9], [5, np.nan, 1], [3.667, 4, 8.333], [0.333, 0, 0], [9, 9, 7], [1, 1.667, 2]])
    f0, g = nll_and_grad(out, y)
    eps = 1e-6
    for i, j in [(0, 0), (0, 5), (1, 2), (2, 1), (4, 4), (5, 3)]:
        o = out.copy()
        o[i, j] += eps
        num = (nll_and_grad(o, y)[0] - f0) / eps
        assert abs(num - g[i, j]) < 1e-4, (i, j, num, g[i, j])


def test_backprop_through_net():
    rng = np.random.default_rng(1)
    net = Net.init(4, 6, 8, rng)
    x = rng.normal(0, 1, (5, 4))
    y = rng.choice(np.arange(0, 9.01, 1 / 3), (5, 3))
    out, cache = net.forward(x)
    f0, dout = nll_and_grad(out, y)
    grads = net.backward(cache, dout)
    eps = 1e-6
    for k in (0, 2, 4):
        p = net.w[k]
        p[1, 1] += eps
        num = (nll_and_grad(net.forward(x)[0], y)[0] - f0) / eps
        p[1, 1] -= eps
        assert abs(num - grads[k][1, 1]) < 1e-4


def test_intervals_are_open_at_the_ends():
    lo, hi = interval(np.array([0.0, 4.0, 9.0]))
    assert np.isneginf(lo[0]) and np.isposinf(hi[2]) and np.isclose(hi[1] - lo[1], 1 / 3)


def test_learns_a_simple_relation_and_probabilities_are_coherent():
    rng = np.random.default_rng(2)
    x = rng.normal(0, 1, (6000, 2))
    true = np.clip(3 + 1.5 * x[:, :1] + rng.logistic(0, 0.6, (6000, 1)), 0, 9)
    y = np.round(np.repeat(true, 3, axis=1) * 3) / 3
    m = Forecaster.fit(x, y, seeds=1, hidden=16, epochs=200, batch=256, log=lambda *_: None)
    p5 = m.prob_ge(x[:200], 5)
    p7 = m.prob_ge(x[:200], 7)
    assert np.all(p7 <= p5 + 1e-12)  # monotone in threshold
    d = m.dist(x[:50])
    assert np.allclose(d.sum(-1), 1, atol=1e-9)
    # calibrated on its own training distribution, roughly
    obs = (y[:, 0] >= 5 - 1 / 6).mean()
    assert abs(m.prob_ge(x, 5)[:, 0].mean() - obs) < 0.02

"""Probabilistic Kp forecaster: a small neural network that outputs, for each horizon, a full distribution of the
largest Kp in the next H hours.

The network maps the solar-wind and Kp history to a location mu and a scale s per horizon. Kp is reported in
thirds (0, 1/3, ..., 9), so each observed value is an interval of a latent logistic variable and training
maximises the interval-censored likelihood. The scale is learned per case, so the spread widens when the
solar wind is disturbed. An ensemble of seeds is averaged in probability space.

Pure numpy so the same weights run in the browser (web/src/lib/model.ts) with a parity test.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field

import numpy as np

HALF = 1 / 6  # half a Kp third
LEVELS = np.arange(0, 9.01, 1 / 3)  # every Kp value: 0, 0+, 1-, ... 9


def sig(x):
    return 0.5 * (1 + np.tanh(0.5 * x))  # stable logistic


def softplus(x):
    return np.logaddexp(0, x)


def interval(y):
    """Latent interval edges for observed Kp values (open at 0 and 9)."""
    lo = np.where(y < HALF, -np.inf, y - HALF)
    hi = np.where(y > 9 - HALF, np.inf, y + HALF)
    return lo, hi


@dataclass
class Net:
    w: list = field(default_factory=list)  # [W1, b1, W2, b2, W3, b3]

    @staticmethod
    def init(d_in: int, d_out: int, hidden: int, rng) -> Net:
        def layer(a, b):
            return [rng.normal(0, np.sqrt(2 / a), (a, b)), np.zeros(b)]

        w = layer(d_in, hidden) + layer(hidden, hidden) + layer(hidden, d_out)
        w[-1][0::2] = 3.0  # start mu near typical Kp
        return Net(w)

    def forward(self, x):
        W1, b1, W2, b2, W3, b3 = self.w
        z1 = x @ W1 + b1
        a1 = np.maximum(z1, 0)
        z2 = a1 @ W2 + b2
        a2 = np.maximum(z2, 0)
        out = a2 @ W3 + b3
        return out, (x, z1, a1, z2, a2)

    def backward(self, cache, dout):
        W2, W3 = self.w[2], self.w[4]
        x, z1, a1, z2, a2 = cache
        g3 = a2.T @ dout, dout.sum(0)
        da2 = dout @ W3.T * (z2 > 0)
        g2 = a1.T @ da2, da2.sum(0)
        da1 = da2 @ W2.T * (z1 > 0)
        g1 = x.T @ da1, da1.sum(0)
        return [*g1, *g2, *g3]


def heads(out):
    mu = out[:, 0::2]
    s = softplus(out[:, 1::2]) + 0.05
    return mu, s


def nll_and_grad(out, y):
    """Mean negative log-likelihood over samples and horizons, and d/d(out). y: (n, horizons), NaN = missing."""
    mu, s = heads(out)
    ok = ~np.isnan(y)
    y0 = np.where(ok, y, 0.0)
    lo, hi = interval(y0)
    u = (hi - mu) / s
    l_ = (lo - mu) / s
    Fu, Fl = sig(u), sig(l_)
    p = np.clip(Fu - Fl, 1e-12, None)
    fu = Fu * (1 - Fu)
    fl = Fl * (1 - Fl)
    uu = np.where(np.isinf(u), 0.0, u)
    ll = np.where(np.isinf(l_), 0.0, l_)
    dp_dmu = -(fu - fl) / s
    dp_ds = -(fu * uu - fl * ll) / s
    n = ok.sum()
    w = ok / (p * n)
    dmu = -dp_dmu * w
    ds = -dp_ds * w
    dout = np.zeros_like(out)
    dout[:, 0::2] = dmu
    dout[:, 1::2] = ds * sig(out[:, 1::2])  # d softplus
    return float(-(np.log(p) * ok).sum() / n), dout


@dataclass
class Forecaster:
    mean: np.ndarray
    std: np.ndarray
    nets: list
    heads: tuple = ((0, 3), (0, 6), (0, 12), (3, 6), (6, 9), (9, 12))

    @staticmethod
    def prep(X, mean, std):
        z = (np.asarray(X, float) - mean) / std
        return np.nan_to_num(z, nan=0.0, posinf=0.0, neginf=0.0)

    @classmethod
    def fit(cls, X, Y, *, seeds=5, hidden=48, epochs=40, batch=1024, lr=2e-3, l2=1e-4, val_frac=0.12, log=print):
        X = np.asarray(X, float)
        Y = np.asarray(Y, float)
        mean = np.nanmean(X, 0)
        std = np.nanstd(X, 0) + 1e-9
        Z = cls.prep(X, mean, std)
        n_val = int(len(Z) * val_frac)  # the most recent slice: time-honest early stopping
        Zt, Yt, Zv, Yv = Z[:-n_val], Y[:-n_val], Z[-n_val:], Y[-n_val:]
        nets = []
        for seed in range(seeds):
            rng = np.random.default_rng(seed)
            net = Net.init(Z.shape[1], 2 * Y.shape[1], hidden, rng)
            m = [np.zeros_like(p) for p in net.w]
            v = [np.zeros_like(p) for p in net.w]
            best, best_w, bad, step = np.inf, None, 0, 0
            for ep in range(epochs):
                order = rng.permutation(len(Zt))
                for i in range(0, len(order), batch):
                    j = order[i:i + batch]
                    out, cache = net.forward(Zt[j])
                    _, dout = nll_and_grad(out, Yt[j])
                    grads = net.backward(cache, dout)
                    step += 1
                    for k, (p, g) in enumerate(zip(net.w, grads)):
                        if p.ndim == 2:
                            g = g + l2 * p
                        m[k] = 0.9 * m[k] + 0.1 * g
                        v[k] = 0.999 * v[k] + 0.001 * g * g
                        p -= lr * (m[k] / (1 - 0.9**step)) / (np.sqrt(v[k] / (1 - 0.999**step)) + 1e-8)
                val, _ = nll_and_grad(net.forward(Zv)[0], Yv)
                if val < best - 1e-4:
                    best, best_w, bad = val, [p.copy() for p in net.w], 0
                else:
                    bad += 1
                    if bad >= 4:
                        break
            log(f"  seed {seed}: val nll {best:.4f} after {ep + 1} epochs")
            nets.append(Net(best_w))
        return cls(mean, std, nets)

    def params(self, X):
        """(mu, s) per net: arrays (nets, n, horizons)."""
        Z = self.prep(X, self.mean, self.std)
        outs = [heads(net.forward(Z)[0]) for net in self.nets]
        return np.stack([o[0] for o in outs]), np.stack([o[1] for o in outs])

    def prob_ge(self, X, k):
        """P(largest Kp in the window >= k) per horizon; k is on the thirds scale (5- = 4.667 counts as 5)."""
        mu, s = self.params(X)
        return sig((mu - (k - HALF)) / s).mean(0)

    def dist(self, X, levels=LEVELS):
        """Probability of each Kp third, per horizon: (n, horizons, 28)."""
        mu, s = self.params(X)
        lo, hi = interval(levels)
        F = lambda e: sig((e[None, None, None, :] - mu[..., None]) / s[..., None])
        return (F(hi) - F(lo)).mean(0)

    def to_json(self) -> dict:
        return {
            "features_mean": self.mean.tolist(), "features_std": self.std.tolist(), "heads": [list(h) for h in self.heads],
            "nets": [[np.round(p, 6).tolist() for p in n.w] for n in self.nets],
        }

    @classmethod
    def from_json(cls, d: dict) -> Forecaster:
        nets = [Net([np.array(p) for p in w]) for w in d["nets"]]
        return cls(np.array(d["features_mean"]), np.array(d["features_std"]), nets, tuple(tuple(h) for h in d["heads"]))

    def save(self, path):
        path.write_text(json.dumps(self.to_json()))

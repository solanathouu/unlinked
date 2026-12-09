#!/usr/bin/env python3
"""Tempo and beat phase of an audio file, stdlib only (ffmpeg decodes). Usage: tempo.py <file> [bpm_min bpm_max]
Onset envelope = half-wave rectified difference of log energy in 3 bands, hop 5 ms ; tempo = autocorrelation peak
(parabolic refinement) ; phase = offset of the beat grid that collects the most onset energy."""
import math, struct, subprocess, sys

SR, HOP = 16000, 80  # 5 ms hop


def decode(path, flt):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-af", flt, "-ac", "1", "-ar", str(SR), "-f", "s16le", "-"],
                         capture_output=True).stdout
    return struct.unpack(f"<{len(raw) // 2}h", raw)


def envelope(x):
    n = len(x) // HOP
    e = [math.log10(1e-3 + sum(v * v for v in x[i * HOP:(i + 1) * HOP]) / HOP) for i in range(n)]
    return [max(0.0, e[i] - e[i - 1]) for i in range(1, n)]


def main():
    path = sys.argv[1]
    lo, hi = (float(sys.argv[2]), float(sys.argv[3])) if len(sys.argv) > 3 else (70.0, 190.0)
    bands = ["lowpass=f=150", "bandpass=f=1200:width_type=h:w=1600", "highpass=f=6000"]
    envs = [envelope(decode(path, b)) for b in bands]
    n = min(map(len, envs))
    o = [sum(e[i] for e in envs) for i in range(n)]
    m = sum(o) / n
    o = [v - m for v in o]
    fps = SR / HOP
    lag_lo, lag_hi = int(60 * fps / hi), int(60 * fps / lo) + 1
    ac = {L: sum(o[i] * o[i + L] for i in range(n - L)) / (n - L) for L in range(lag_lo - 1, lag_hi + 2)}
    # comb score: a true beat period also correlates at 2x and 4x the lag
    def score(L):
        s = ac[L]
        for k in (2, 4):
            LL = L * k
            if LL < n // 2:
                s += 0.5 * sum(o[i] * o[i + LL] for i in range(n - LL)) / (n - LL)
        return s
    best = max(range(lag_lo, lag_hi + 1), key=score)
    a, b, c = ac[best - 1], ac[best], ac[best + 1]
    lag = best + (0.5 * (a - c) / (a - 2 * b + c) if (a - 2 * b + c) else 0)
    bpm = 60 * fps / lag
    top = sorted(range(lag_lo, lag_hi + 1), key=lambda L: -ac[L])[:5]
    # phase: shift of the grid with the most onset energy
    def grid(ph):
        t, s = ph, 0.0
        while t < n - 1:
            s += max(0.0, o[int(round(t))])
            t += lag
        return s
    ph = max((k * 0.5 for k in range(int(lag * 2))), key=grid)
    first = [v for v in envs[0]]
    thr = 0.5 * max(first)
    first_low = next((i for i, v in enumerate(first) if v > thr), None)
    print(f"tempo {bpm:.2f} bpm (période {lag / fps * 1000:.1f} ms) | premier temps de la grille à {ph / fps:.3f} s"
          f" | première attaque grave à {first_low / fps:.3f} s | autres pics : "
          + ", ".join(f"{60 * fps / L:.1f}" for L in top))


if __name__ == "__main__":
    main()

package campusflow.core;

/**
 * Piecewise-linear walking-time multiplier m(t) >= 1 over minutes of the day. This is a MODEL
 * (an assumption about class-change crowding), not measured data.
 *
 * <p>Traversing an edge with free-flow time c when departing at t takes c * m(t). The network has the
 * FIFO property (leaving later never means arriving earlier) iff d/dt [t + c*m(t)] >= 0, i.e.
 * c * m'(t) >= -1. {@link #requireFifo(double)} verifies this so time-dependent Dijkstra is exact.
 */
public final class CongestionProfile {
    private final double[] t, m;

    public CongestionProfile(double[] minutes, double[] multipliers) {
        if (minutes.length != multipliers.length || minutes.length < 1) throw new IllegalArgumentException("bad profile");
        for (int i = 0; i < minutes.length; i++) {
            if (!(multipliers[i] >= 1)) throw new IllegalArgumentException("multiplier must be >= 1");
            if (i > 0 && !(minutes[i] > minutes[i - 1])) throw new IllegalArgumentException("minutes must increase");
        }
        t = minutes.clone(); m = multipliers.clone();
    }

    public static CongestionProfile none() { return new CongestionProfile(new double[]{0}, new double[]{1}); }

    /** Bumps of height {@code amplitude} around each class change between 09:00 and 17:00 (ramp up 5 min, down 10 min). */
    public static CongestionProfile classChanges(double amplitude) {
        int bumps = 9;
        double[] ts = new double[3 * bumps + 2], ms = new double[3 * bumps + 2];
        int k = 0; ts[k] = 0; ms[k++] = 1;
        for (int i = 0; i < bumps; i++) {
            double base = (8 + i) * 60 + 50; // hh:50
            ts[k] = base; ms[k++] = 1;
            ts[k] = base + 5; ms[k++] = 1 + amplitude;
            ts[k] = base + 15; ms[k++] = 1;
        }
        ts[k] = 24 * 60; ms[k] = 1;
        return new CongestionProfile(ts, ms);
    }

    public double at(double minute) {
        if (minute <= t[0]) return m[0];
        if (minute >= t[t.length - 1]) return m[m.length - 1];
        int lo = 0, hi = t.length - 1;
        while (hi - lo > 1) { int mid = (lo + hi) >>> 1; if (t[mid] <= minute) lo = mid; else hi = mid; }
        return m[lo] + (m[hi] - m[lo]) * (minute - t[lo]) / (t[hi] - t[lo]);
    }

    public double minSlope() {
        double s = 0;
        for (int i = 1; i < t.length; i++) s = Math.min(s, (m[i] - m[i - 1]) / (t[i] - t[i - 1]));
        return s;
    }

    /** @throws IllegalStateException if some edge with free-flow time up to maxEdgeMinutes could violate FIFO. */
    public void requireFifo(double maxEdgeMinutes) {
        if (maxEdgeMinutes * -minSlope() >= 1) throw new IllegalStateException("profile violates FIFO for edges of " + maxEdgeMinutes + " min");
    }
}

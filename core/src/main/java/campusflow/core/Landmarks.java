package campusflow.core;

import java.util.Random;

/**
 * ALT preprocessing (A*, Landmarks, Triangle inequality). For landmark L the triangle inequality gives
 * |d(L,t) - d(L,v)| <= d(v,t) on an undirected graph, so max over landmarks is an admissible, consistent
 * heuristic. If edge costs only ever increase after preprocessing (e.g. path closures), the bounds stay valid.
 */
public final class Landmarks {
    private final double[][] dist; // [landmark][node]
    public final int[] ids;

    private Landmarks(int[] ids, double[][] dist) { this.ids = ids; this.dist = dist; }

    /** Farthest-point landmark selection, seeded for reproducibility. Preprocessing: k full Dijkstra runs. */
    public static Landmarks build(Router router, double[] cost, int k, long seed) {
        Graph g = router.graph();
        if (k < 1 || k > g.n) throw new IllegalArgumentException("bad landmark count");
        int[] ids = new int[k]; double[][] d = new double[k][];
        int first = new Random(seed).nextInt(g.n);
        double[] fromFirst = router.distancesFrom(first, cost);
        int pick = farthestFinite(fromFirst, null, first);
        double[] minDist = new double[g.n];
        java.util.Arrays.fill(minDist, Double.POSITIVE_INFINITY);
        for (int i = 0; i < k; i++) {
            ids[i] = pick; d[i] = router.distancesFrom(pick, cost);
            for (int v = 0; v < g.n; v++) if (d[i][v] < minDist[v]) minDist[v] = d[i][v];
            pick = farthestFinite(minDist, ids, -1);
            if (pick < 0) { ids = java.util.Arrays.copyOf(ids, i + 1); d = java.util.Arrays.copyOf(d, i + 1); break; }
        }
        return new Landmarks(ids, d);
    }

    private static int farthestFinite(double[] dist, int[] excluded, int fallback) {
        int best = fallback; double bd = -1;
        for (int v = 0; v < dist.length; v++) {
            double x = dist[v];
            if (!Double.isFinite(x) || x <= bd) continue;
            if (excluded != null) { boolean skip = false; for (int id : excluded) if (id == v) { skip = true; break; } if (skip) continue; }
            best = v; bd = x;
        }
        return best;
    }

    public double bound(int v, int t) {
        double best = 0;
        for (double[] dl : dist) {
            double dv = dl[v], dt = dl[t];
            if (!Double.isFinite(dv) || !Double.isFinite(dt)) continue;
            double x = Math.abs(dt - dv);
            if (x > best) best = x;
        }
        return best;
    }

    public long approxBytes() { return 8L * dist.length * (dist.length == 0 ? 0 : dist[0].length); }
}

package campusflow.core;

import java.util.Arrays;

/** Visiting several destinations: exact (Held-Karp) for up to 12 stops, 2-opt heuristic beyond that. */
public final class MultiStop {
    private MultiStop() {}
    public static final int EXACT_LIMIT = 12;

    /** @param order node ids in visiting order (excluding start); {@code exact} is false when the heuristic was used. */
    public record Tour(boolean found, int[] order, double cost, boolean exact) {}

    /** @param end fixed final node, or -1 for an open tour that may finish at any stop. */
    public static Tour plan(Router r, int start, int[] stops, int end, double[] cost) {
        int k = stops.length;
        if (k == 0) return new Tour(true, new int[0], end >= 0 ? r.dijkstra(start, end, cost).cost() : 0, true);
        int[] pts = new int[k + 1 + (end >= 0 ? 1 : 0)];
        pts[0] = start; System.arraycopy(stops, 0, pts, 1, k); if (end >= 0) pts[k + 1] = end;
        double[][] d = new double[pts.length][];
        for (int i = 0; i < pts.length; i++) {
            double[] all = r.distancesFrom(pts[i], cost);
            d[i] = new double[pts.length];
            for (int j = 0; j < pts.length; j++) d[i][j] = all[pts[j]];
        }
        boolean exact = k <= EXACT_LIMIT;
        int[] idx = exact ? heldKarp(d, k, end >= 0) : twoOpt(d, k, end >= 0);
        double total = tourCost(d, idx, end >= 0);
        if (!Double.isFinite(total)) return new Tour(false, new int[0], Double.POSITIVE_INFINITY, exact);
        int[] order = new int[k];
        for (int i = 0; i < k; i++) order[i] = stops[idx[i] - 1];
        return new Tour(true, order, total, exact);
    }

    /** idx = stop indices (1..k) in visiting order. */
    private static double tourCost(double[][] d, int[] idx, boolean hasEnd) {
        double c = 0; int prev = 0;
        for (int s : idx) { c += d[prev][s]; prev = s; }
        if (hasEnd) c += d[prev][d.length - 1];
        return c;
    }

    private static int[] heldKarp(double[][] d, int k, boolean hasEnd) {
        int full = (1 << k) - 1; double INF = Double.POSITIVE_INFINITY;
        double[][] dp = new double[1 << k][k]; int[][] from = new int[1 << k][k];
        for (double[] row : dp) Arrays.fill(row, INF);
        for (int j = 0; j < k; j++) dp[1 << j][j] = d[0][j + 1];
        for (int mask = 1; mask <= full; mask++)
            for (int j = 0; j < k; j++) {
                if ((mask & (1 << j)) == 0 || dp[mask][j] == INF) continue;
                for (int nx = 0; nx < k; nx++) {
                    if ((mask & (1 << nx)) != 0) continue;
                    int nm = mask | (1 << nx); double c = dp[mask][j] + d[j + 1][nx + 1];
                    if (c < dp[nm][nx]) { dp[nm][nx] = c; from[nm][nx] = j; }
                }
            }
        int bestJ = 0; double best = INF;
        for (int j = 0; j < k; j++) {
            double c = dp[full][j] + (hasEnd ? d[j + 1][d.length - 1] : 0);
            if (c < best) { best = c; bestJ = j; }
        }
        int[] idx = new int[k]; int mask = full, j = bestJ;
        for (int i = k - 1; i >= 0; i--) { idx[i] = j + 1; int pj = from[mask][j]; mask &= ~(1 << j); j = pj; }
        return idx;
    }

    private static int[] twoOpt(double[][] d, int k, boolean hasEnd) {
        int[] idx = new int[k]; boolean[] used = new boolean[k + 1]; int cur = 0;
        for (int i = 0; i < k; i++) {
            int best = -1;
            for (int s = 1; s <= k; s++) if (!used[s] && (best < 0 || d[cur][s] < d[cur][best])) best = s;
            idx[i] = best; used[best] = true; cur = best;
        }
        boolean improved = true;
        while (improved) {
            improved = false;
            for (int i = 0; i < k - 1; i++) for (int j = i + 1; j < k; j++) {
                double before = tourCost(d, idx, hasEnd);
                reverse(idx, i, j);
                if (tourCost(d, idx, hasEnd) < before - 1e-9) improved = true; else reverse(idx, i, j);
            }
        }
        return idx;
    }

    private static void reverse(int[] a, int i, int j) { while (i < j) { int t = a[i]; a[i++] = a[j]; a[j--] = t; } }
}

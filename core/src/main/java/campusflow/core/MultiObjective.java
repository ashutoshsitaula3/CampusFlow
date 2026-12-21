package campusflow.core;

import java.util.ArrayList;
import java.util.List;

/**
 * Multi-objective routing over distance (m), walking time (s) and accessibility burden.
 *
 * <p>Method: weighted-sum scalarization swept over a grid of weights on the simplex, followed by
 * dominance filtering. Limitation (important for interviews): scalarization only finds SUPPORTED
 * Pareto-optimal paths (vertices of the convex hull of the objective space); non-supported
 * Pareto-optimal paths require label-setting (e.g. Martins' algorithm).
 */
public final class MultiObjective {
    private MultiObjective() {}

    public record Objectives(double metres, double seconds, double burden) {
        boolean dominates(Objectives o) {
            boolean le = metres <= o.metres + 1e-9 && seconds <= o.seconds + 1e-9 && burden <= o.burden + 1e-9;
            boolean lt = metres < o.metres - 1e-9 || seconds < o.seconds - 1e-9 || burden < o.burden - 1e-9;
            return le && lt;
        }
    }

    public record Point(int[] nodes, Objectives objectives, double wDistance, double wTime, double wBurden) {}

    /** Accessibility burden in "burden-metres": stairs and steep segments count extra per metre (modelled weights). */
    public static double[] burden(Graph g, double stairsPerMetre, double steepPerMetre) {
        double[] c = new double[g.m];
        for (int e = 0; e < g.m; e++) {
            double w = 0;
            if ((g.flags[e] & Graph.STAIRS) != 0) w += stairsPerMetre;
            if ((g.flags[e] & Graph.STEEP) != 0) w += steepPerMetre;
            c[e] = g.len[e] * w;
        }
        return c;
    }

    public static Objectives evaluate(Router r, int[] nodes, double[] dist, double[] time, double[] burden) {
        double m = 0, s = 0, b = 0;
        for (int i = 1; i < nodes.length; i++) {
            int e = r.edgeBetween(nodes[i - 1], nodes[i], dist);
            m += dist[e]; s += time[e]; b += burden[e];
        }
        return new Objectives(m, s, b);
    }

    /** Single scalarized solve. Weights apply to each objective normalised by its mean per-edge value. */
    public static Point solve(Router r, int s, int t, double[] dist, double[] time, double[] burden, double wd, double wt, double wb) {
        double[] cost = scalarize(dist, time, burden, wd, wt, wb);
        PathResult p = r.astar(s, t, cost);
        if (!p.found()) return null;
        return new Point(p.nodes(), evaluate(r, p.nodes(), dist, time, burden), wd, wt, wb);
    }

    public static double[] scalarize(double[] dist, double[] time, double[] burden, double wd, double wt, double wb) {
        double md = mean(dist), mt = mean(time), mb = Math.max(mean(burden), 1e-12);
        double[] c = new double[dist.length];
        for (int e = 0; e < c.length; e++) {
            if (dist[e] == Double.POSITIVE_INFINITY || time[e] == Double.POSITIVE_INFINITY) { c[e] = Double.POSITIVE_INFINITY; continue; }
            // tiny distance term keeps every cost strictly positive and lower-bounded by length (admissible A*).
            c[e] = wd * dist[e] / md + wt * time[e] / mt + wb * burden[e] / mb + 1e-6 * dist[e] / md;
        }
        return c;
    }

    /** Sweeps weights on a grid with the given resolution and returns the non-dominated distinct paths. */
    public static List<Point> paretoSweep(Router r, int s, int t, double[] dist, double[] time, double[] burden, int resolution) {
        List<Point> found = new ArrayList<>();
        java.util.Set<String> seen = new java.util.HashSet<>();
        for (int i = 0; i <= resolution; i++) for (int j = 0; i + j <= resolution; j++) {
            int k = resolution - i - j;
            Point p = solve(r, s, t, dist, time, burden, i / (double) resolution, j / (double) resolution, k / (double) resolution);
            if (p != null && seen.add(java.util.Arrays.toString(p.nodes()))) found.add(p);
        }
        List<Point> front = new ArrayList<>();
        for (Point p : found) {
            boolean dominated = false;
            for (Point q : found) if (q != p && q.objectives().dominates(p.objectives())) { dominated = true; break; }
            if (!dominated) front.add(p);
        }
        return front;
    }

    private static double mean(double[] x) {
        double s = 0; int n = 0;
        for (double v : x) if (v != Double.POSITIVE_INFINITY) { s += v; n++; }
        return n == 0 ? 1 : s / n;
    }
}

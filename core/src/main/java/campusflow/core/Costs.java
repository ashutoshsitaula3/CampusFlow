package campusflow.core;

import java.util.Arrays;

/** Builders for per-edge cost vectors. {@code Double.POSITIVE_INFINITY} marks a blocked edge. */
public final class Costs {
    private Costs() {}

    public static double[] distance(Graph g) { return g.len.clone(); }

    /** Walking time in seconds. Stairs and steep segments are slower by the given factors. */
    public static double[] walkSeconds(Graph g, double metresPerSecond, double stairsFactor, double steepFactor) {
        if (!(metresPerSecond > 0)) throw new IllegalArgumentException("speed must be positive");
        double[] c = new double[g.m];
        for (int e = 0; e < g.m; e++) {
            double f = 1;
            if ((g.flags[e] & Graph.STAIRS) != 0) f *= stairsFactor;
            if ((g.flags[e] & Graph.STEEP) != 0) f *= steepFactor;
            c[e] = g.len[e] / metresPerSecond * f;
        }
        return c;
    }

    /** Returns a copy of {@code base} with the given edges blocked. */
    public static double[] close(double[] base, int... edges) {
        double[] c = base.clone();
        for (int e : edges) c[e] = Double.POSITIVE_INFINITY;
        return c;
    }

    /** Returns a copy of {@code base} with all stair edges blocked (step-free routing). */
    public static double[] avoidStairs(Graph g, double[] base) {
        double[] c = base.clone();
        for (int e = 0; e < g.m; e++) if ((g.flags[e] & Graph.STAIRS) != 0) c[e] = Double.POSITIVE_INFINITY;
        return c;
    }

    /**
     * Largest factor f such that cost[e] >= f * length[e] for every open edge. With this factor,
     * f * straightLine(u,v) is an admissible, consistent A* heuristic for the cost vector.
     */
    public static double lowerBoundFactor(Graph g, double[] cost) {
        double f = Double.POSITIVE_INFINITY;
        for (int e = 0; e < g.m; e++) if (cost[e] != Double.POSITIVE_INFINITY) f = Math.min(f, cost[e] / g.len[e]);
        return Double.isFinite(f) ? f : 0;
    }

    public static double[] copy(double[] c) { return Arrays.copyOf(c, c.length); }
}

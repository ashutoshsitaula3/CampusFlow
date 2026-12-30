package campusflow.core;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Random;

/**
 * Reproducible synthetic street-like graphs for benchmarking and tests: a jittered lattice made
 * connected by a random spanning tree, plus extra lattice edges and occasional diagonals.
 * Every edge is flagged SIMULATED. Same (n, seed) always yields the same graph.
 */
public final class GraphGenerator {
    private GraphGenerator() {}
    public static final double CENTER_LAT = 39.8310, CENTER_LON = -77.2330; // arbitrary anchor near Gettysburg, PA

    public static Graph streetLike(int n, long seed) { return streetLike(n, seed, 25.0, 0.55, 0.03); }

    public static Graph streetLike(int n, long seed, double spacingMetres, double extraEdgeProb, double diagonalProb) {
        if (n < 2) throw new IllegalArgumentException("n must be >= 2");
        Random rnd = new Random(seed);
        int cols = (int) Math.ceil(Math.sqrt(n)), rows = (int) Math.ceil(n / (double) cols);
        Graph.Builder b = Graph.builder(true);
        double mPerLat = 111_320.0, mPerLon = 111_320.0 * Math.cos(Math.toRadians(CENTER_LAT));
        for (int i = 0; i < n; i++) {
            int r = i / cols, c = i % cols;
            double y = (r - rows / 2.0) * spacingMetres + (rnd.nextDouble() - 0.5) * 0.6 * spacingMetres;
            double x = (c - cols / 2.0) * spacingMetres + (rnd.nextDouble() - 0.5) * 0.6 * spacingMetres;
            b.addNode(CENTER_LAT + y / mPerLat, CENTER_LON + x / mPerLon);
        }
        List<int[]> cand = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            int r = i / cols, c = i % cols;
            if (c + 1 < cols && i + 1 < n) cand.add(new int[]{i, i + 1});
            if (i + cols < n) cand.add(new int[]{i, i + cols});
            if (c + 1 < cols && i + cols + 1 < n && rnd.nextDouble() < diagonalProb) cand.add(new int[]{i, i + cols + 1});
        }
        Collections.shuffle(cand, rnd);
        int[] uf = new int[n]; for (int i = 0; i < n; i++) uf[i] = i;
        List<int[]> extra = new ArrayList<>();
        for (int[] e : cand) {
            int ru = find(uf, e[0]), rv = find(uf, e[1]);
            if (ru != rv) { uf[ru] = rv; add(b, rnd, e); } else extra.add(e);
        }
        for (int[] e : extra) if (rnd.nextDouble() < extraEdgeProb) add(b, rnd, e);
        return b.build();
    }

    private static void add(Graph.Builder b, Random rnd, int[] e) {
        int flags = Graph.SIMULATED;
        double x = rnd.nextDouble();
        if (x < 0.02) flags |= Graph.STAIRS; else if (x < 0.07) flags |= Graph.STEEP;
        b.addEdgeByDetour(e[0], e[1], 1.0 + 0.3 * rnd.nextDouble(), flags);
    }

    private static int find(int[] uf, int x) { while (uf[x] != x) { uf[x] = uf[uf[x]]; x = uf[x]; } return x; }
}

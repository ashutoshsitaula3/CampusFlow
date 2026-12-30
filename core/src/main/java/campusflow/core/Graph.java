package campusflow.core;

import java.util.Arrays;

/**
 * Immutable undirected graph in compressed-sparse-row (CSR) form.
 *
 * <p>Every undirected edge e = {u,v} is stored as two arcs (u→v and v→u) that share the edge id,
 * so per-edge attributes (length, flags, costs) live in flat arrays indexed by edge id.
 * Coordinates are either geographic (latitude/longitude in degrees) or planar (metres); the metric
 * defines the straight-line lower bound used by A*.
 *
 * <p>Invariant enforced at build time: {@code length(e) >= lowerBound(u,v)}. This is what makes the
 * straight-line heuristic admissible and consistent.
 */
public final class Graph {
    /** Edge flag: stair segment (not step-free). */
    public static final byte STAIRS = 1;
    /** Edge flag: steep slope. */
    public static final byte STEEP = 2;
    /** Edge flag: geometry/attributes are simulated, not surveyed. */
    public static final byte SIMULATED = 4;

    public final int n, m;
    public final boolean geographic;
    /** Geographic: lat (a) / lon (b) in degrees. Planar: x (a) / y (b) in metres. */
    public final double[] a, b;
    public final int[] off;     // size n+1
    public final int[] head;    // size 2m: arc -> head node
    public final int[] edgeOf;  // size 2m: arc -> edge id
    public final int[] eu, ev;  // size m: edge endpoints
    public final double[] len;  // size m: metres
    public final byte[] flags;  // size m

    private final double[] latRad, lonRad, cosLat; // geographic cache

    private Graph(boolean geographic, double[] a, double[] b, int[] eu, int[] ev, double[] len, byte[] flags) {
        this.geographic = geographic;
        this.n = a.length;
        this.m = eu.length;
        this.a = a; this.b = b; this.eu = eu; this.ev = ev; this.len = len; this.flags = flags;
        int[] deg = new int[n + 1];
        for (int e = 0; e < m; e++) { deg[eu[e]]++; deg[ev[e]]++; }
        off = new int[n + 1];
        for (int i = 0; i < n; i++) off[i + 1] = off[i] + deg[i];
        head = new int[2 * m];
        edgeOf = new int[2 * m];
        int[] fill = Arrays.copyOf(off, n);
        for (int e = 0; e < m; e++) {
            int p = fill[eu[e]]++; head[p] = ev[e]; edgeOf[p] = e;
            int q = fill[ev[e]]++; head[q] = eu[e]; edgeOf[q] = e;
        }
        if (geographic) {
            latRad = new double[n]; lonRad = new double[n]; cosLat = new double[n];
            for (int i = 0; i < n; i++) {
                latRad[i] = Math.toRadians(a[i]); lonRad[i] = Math.toRadians(b[i]); cosLat[i] = Math.cos(latRad[i]);
            }
        } else { latRad = lonRad = cosLat = null; }
    }

    /** Straight-line lower bound (metres) on any path length between two nodes. */
    public double lowerBound(int u, int v) {
        if (!geographic) return Math.hypot(a[u] - a[v], b[u] - b[v]);
        double s1 = Math.sin((latRad[v] - latRad[u]) * 0.5), s2 = Math.sin((lonRad[v] - lonRad[u]) * 0.5);
        double h = s1 * s1 + cosLat[u] * cosLat[v] * s2 * s2;
        return 2 * GeoMath.EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
    }

    public int degree(int u) { return off[u + 1] - off[u]; }

    /** Approximate retained heap size of the graph arrays in bytes (arrays only). */
    public long approxBytes() {
        long bytes = 8L * (a.length + b.length + len.length) + 4L * (off.length + head.length + edgeOf.length + eu.length + ev.length) + flags.length;
        if (geographic) bytes += 8L * 3 * n;
        return bytes;
    }

    public static Builder builder(boolean geographic) { return new Builder(geographic); }

    public static final class Builder {
        private final boolean geographic;
        private double[] a = new double[16], b = new double[16];
        private int n;
        private int[] eu = new int[16], ev = new int[16];
        private double[] len = new double[16];
        private byte[] flags = new byte[16];
        private int m;

        private Builder(boolean geographic) { this.geographic = geographic; }

        public int addNode(double a0, double b0) {
            if (!Double.isFinite(a0) || !Double.isFinite(b0)) throw new IllegalArgumentException("non-finite coordinate");
            if (geographic && (Math.abs(a0) > 90 || Math.abs(b0) > 180)) throw new IllegalArgumentException("latitude/longitude out of range");
            if (n == a.length) { a = Arrays.copyOf(a, n * 2); b = Arrays.copyOf(b, n * 2); }
            a[n] = a0; b[n] = b0; return n++;
        }

        /** Adds an undirected edge. Length must be at least the straight-line distance (1e-6 m slack). */
        public int addEdge(int u, int v, double metres, int edgeFlags) {
            if (u < 0 || v < 0 || u >= n || v >= n || u == v) throw new IllegalArgumentException("bad endpoints " + u + "," + v);
            if (!(metres > 0) || !Double.isFinite(metres)) throw new IllegalArgumentException("edge length must be positive and finite");
            double lb = straightLine(u, v);
            if (metres < lb - 1e-6) throw new IllegalArgumentException("edge shorter than straight line: " + metres + " < " + lb);
            if (m == eu.length) { int c = m * 2; eu = Arrays.copyOf(eu, c); ev = Arrays.copyOf(ev, c); len = Arrays.copyOf(len, c); flags = Arrays.copyOf(flags, c); }
            eu[m] = u; ev[m] = v; len[m] = metres; flags[m] = (byte) edgeFlags; return m++;
        }

        /** Adds an edge whose length is the straight-line distance times a detour factor (>= 1). */
        public int addEdgeByDetour(int u, int v, double detour, int edgeFlags) {
            if (!(detour >= 1)) throw new IllegalArgumentException("detour factor must be >= 1");
            return addEdge(u, v, Math.max(straightLine(u, v) * detour, 1e-3), edgeFlags);
        }

        private double straightLine(int u, int v) {
            return geographic ? GeoMath.haversine(a[u], b[u], a[v], b[v]) : Math.hypot(a[u] - a[v], b[u] - b[v]);
        }

        public Graph build() {
            return new Graph(geographic, Arrays.copyOf(a, n), Arrays.copyOf(b, n), Arrays.copyOf(eu, m), Arrays.copyOf(ev, m), Arrays.copyOf(len, m), Arrays.copyOf(flags, m));
        }
    }
}

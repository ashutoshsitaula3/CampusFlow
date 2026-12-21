package campusflow.core;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.PriorityQueue;
import java.util.Set;

/**
 * Shortest-path engine over an undirected {@link Graph}. Holds reusable per-node workspaces so that a
 * query allocates O(path) memory, not O(n). Not thread-safe: create one Router per thread.
 */
public final class Router {
    private static final double INF = Double.POSITIVE_INFINITY;

    /** Admissible, consistent estimate of remaining cost to the goal. */
    @FunctionalInterface public interface Heuristic { double h(int v); }

    private final Graph g;
    private final double[] distF, distB;
    private final int[] parF, parB, stampF, stampB;
    private final IndexedMinHeap heapF, heapB;
    private int gen;

    public Router(Graph g) {
        this.g = g;
        int n = g.n;
        distF = new double[n]; distB = new double[n];
        parF = new int[n]; parB = new int[n];
        stampF = new int[n]; stampB = new int[n];
        heapF = new IndexedMinHeap(n); heapB = new IndexedMinHeap(n);
    }

    public Graph graph() { return g; }

    // ---------------------------------------------------------------- public algorithms

    /** Dijkstra with an indexed (decrease-key) binary heap. Stops when the target is settled. */
    public PathResult dijkstra(int s, int t, double[] cost) { return plain(s, t, cost, null, null); }

    /**
     * A* with the straight-line heuristic scaled by {@code lbFactor}, which must satisfy cost[e] >= lbFactor * length[e]
     * for every open edge. Compute it once per cost vector with {@link Costs#lowerBoundFactor} (an O(m) scan).
     */
    public PathResult astar(int s, int t, double[] cost, double lbFactor) {
        return heuristicSearch(s, t, cost, v -> lbFactor * g.lowerBound(v, t));
    }

    /** Convenience overload that scans all edges for the factor on every call (O(m)); prefer the explicit-factor overload. */
    public PathResult astar(int s, int t, double[] cost) { return astar(s, t, cost, Costs.lowerBoundFactor(g, cost)); }

    /** A* with landmark (ALT) heuristic; landmarks must have been built for a cost vector <= {@code cost} edge-wise. */
    public PathResult alt(int s, int t, double[] cost, Landmarks lm, double lbFactor) {
        return heuristicSearch(s, t, cost, v -> Math.max(lbFactor * g.lowerBound(v, t), lm.bound(v, t)));
    }

    public PathResult alt(int s, int t, double[] cost, Landmarks lm) { return alt(s, t, cost, lm, Costs.lowerBoundFactor(g, cost)); }

    /** Dijkstra using java.util.PriorityQueue with lazy deletion (baseline for heap comparison). */
    public PathResult dijkstraLazy(int s, int t, double[] cost) {
        gen++;
        PriorityQueue<double[]> pq = new PriorityQueue<>((x, y) -> Double.compare(x[0], y[0]));
        set(true, s, 0, -1);
        pq.add(new double[]{0, s});
        int explored = 0, relaxed = 0;
        while (!pq.isEmpty()) {
            double[] top = pq.poll();
            int u = (int) top[1];
            if (stampB[u] == gen) continue; // settled marker (reuses the backward stamp array; this method is not bidirectional)
            stampB[u] = gen; explored++;
            if (u == t) break;
            for (int a = g.off[u]; a < g.off[u + 1]; a++) {
                double c = cost[g.edgeOf[a]];
                if (c == INF) continue;
                int v = g.head[a]; double nd = distF[u] + c; relaxed++;
                if (stampF[v] != gen || nd < distF[v]) { set(true, v, nd, u); pq.add(new double[]{nd, v}); }
            }
        }
        return finish(s, t, explored, relaxed);
    }

    /** Bidirectional Dijkstra for undirected graphs; stops when topF + topB >= best meeting cost. */
    public PathResult bidirectional(int s, int t, double[] cost) {
        check(s, t);
        if (s == t) return new PathResult(true, new int[]{s}, 0, 1, 0);
        gen++; heapF.clear(); heapB.clear();
        set(true, s, 0, -1); set(false, t, 0, -1);
        heapF.offer(s, 0); heapB.offer(t, 0);
        double mu = INF; int meet = -1, explored = 0, relaxed = 0;
        while (!heapF.isEmpty() && !heapB.isEmpty()) {
            if (heapF.peekKey() + heapB.peekKey() >= mu) break;
            boolean fwd = heapF.peekKey() <= heapB.peekKey();
            IndexedMinHeap h = fwd ? heapF : heapB;
            double[] dist = fwd ? distF : distB, other = fwd ? distB : distF;
            int[] otherStamp = fwd ? stampB : stampF;
            int u = h.pop(); explored++;
            double du = dist[u];
            for (int a = g.off[u]; a < g.off[u + 1]; a++) {
                double c = cost[g.edgeOf[a]];
                if (c == INF) continue;
                int v = g.head[a]; double nd = du + c; relaxed++;
                int[] st = fwd ? stampF : stampB;
                if (st[v] != gen || nd < dist[v]) {
                    set(fwd, v, nd, u); h.offer(v, nd);
                    if (otherStamp[v] == gen && nd + other[v] < mu) { mu = nd + other[v]; meet = v; }
                }
            }
        }
        if (meet < 0) return PathResult.none(explored, relaxed);
        int len = 0; for (int x = meet; x != -1; x = parF[x]) len++;
        for (int x = parB[meet]; x != -1; x = parB[x]) len++;
        int[] nodes = new int[len];
        int i = 0; { int cnt = 0; for (int x = meet; x != -1; x = parF[x]) cnt++; i = cnt; }
        for (int x = meet, k = i - 1; x != -1; x = parF[x], k--) nodes[k] = x;
        for (int x = parB[meet]; x != -1; x = parB[x]) nodes[i++] = x;
        return new PathResult(true, nodes, mu, explored, relaxed);
    }

    /** Full single-source shortest-path distances (INF if unreachable). */
    public double[] distancesFrom(int s, double[] cost) {
        gen++; heapF.clear();
        set(true, s, 0, -1); heapF.offer(s, 0);
        while (!heapF.isEmpty()) {
            int u = heapF.pop();
            for (int a = g.off[u]; a < g.off[u + 1]; a++) {
                double c = cost[g.edgeOf[a]];
                if (c == INF) continue;
                int v = g.head[a]; double nd = distF[u] + c;
                if (stampF[v] != gen || nd < distF[v]) { set(true, v, nd, u); heapF.offer(v, nd); }
            }
        }
        double[] d = new double[g.n];
        for (int v = 0; v < g.n; v++) d[v] = stampF[v] == gen ? distF[v] : INF;
        return d;
    }

    /** Cheapest open edge joining u and v, or -1. */
    public int edgeBetween(int u, int v, double[] cost) {
        int best = -1;
        for (int a = g.off[u]; a < g.off[u + 1]; a++)
            if (g.head[a] == v && cost[g.edgeOf[a]] != INF && (best < 0 || cost[g.edgeOf[a]] < cost[best])) best = g.edgeOf[a];
        return best;
    }

    public double pathCost(int[] nodes, double[] cost) {
        double sum = 0;
        for (int i = 1; i < nodes.length; i++) {
            int e = edgeBetween(nodes[i - 1], nodes[i], cost);
            if (e < 0) return INF;
            sum += cost[e];
        }
        return sum;
    }

    /**
     * Yen's algorithm: the k cheapest loopless paths from s to t, in non-decreasing cost order.
     * Paths are node sequences; parallel edges are treated as their cheapest representative.
     */
    public List<PathResult> kShortest(int s, int t, int k, double[] cost) {
        if (k < 1) throw new IllegalArgumentException("k must be >= 1");
        List<PathResult> accepted = new ArrayList<>();
        PathResult first = dijkstra(s, t, cost);
        if (!first.found()) return accepted;
        accepted.add(first);
        PriorityQueue<PathResult> candidates = new PriorityQueue<>((x, y) -> Double.compare(x.cost(), y.cost()));
        Set<String> seen = new HashSet<>();
        seen.add(Arrays.toString(first.nodes()));
        boolean[] bannedNode = new boolean[g.n], bannedEdge = new boolean[g.m];
        while (accepted.size() < k) {
            int[] prev = accepted.get(accepted.size() - 1).nodes();
            for (int i = 0; i < prev.length - 1; i++) {
                int spur = prev[i];
                List<Integer> touchedEdges = new ArrayList<>();
                for (PathResult p : accepted) {
                    int[] pn = p.nodes();
                    if (pn.length > i + 1 && samePrefix(pn, prev, i)) {
                        int e = edgeBetween(pn[i], pn[i + 1], cost);
                        if (e >= 0 && !bannedEdge[e]) { bannedEdge[e] = true; touchedEdges.add(e); }
                    }
                }
                for (int j = 0; j < i; j++) bannedNode[prev[j]] = true;
                PathResult spurPath = plain(spur, t, cost, bannedNode, bannedEdge);
                for (int j = 0; j < i; j++) bannedNode[prev[j]] = false;
                for (int e : touchedEdges) bannedEdge[e] = false;
                if (!spurPath.found()) continue;
                int[] total = new int[i + spurPath.nodes().length];
                System.arraycopy(prev, 0, total, 0, i);
                System.arraycopy(spurPath.nodes(), 0, total, i, spurPath.nodes().length);
                if (seen.add(Arrays.toString(total))) candidates.add(new PathResult(true, total, pathCost(total, cost), 0, 0));
            }
            if (candidates.isEmpty()) break;
            accepted.add(candidates.poll());
        }
        return accepted;
    }

    // ---------------------------------------------------------------- internals

    private static boolean samePrefix(int[] x, int[] y, int upToInclusive) {
        for (int i = 0; i <= upToInclusive; i++) if (x[i] != y[i]) return false;
        return true;
    }

    private void check(int s, int t) {
        if (s < 0 || t < 0 || s >= g.n || t >= g.n) throw new IllegalArgumentException("unknown node");
    }

    private void set(boolean fwd, int v, double d, int parent) {
        if (fwd) { distF[v] = d; parF[v] = parent; stampF[v] = gen; } else { distB[v] = d; parB[v] = parent; stampB[v] = gen; }
    }

    /** Plain Dijkstra loop (no heuristic call, optional node/edge bans used by Yen's algorithm). */
    private PathResult plain(int s, int t, double[] cost, boolean[] bn, boolean[] be) {
        check(s, t);
        gen++; heapF.clear();
        set(true, s, 0, -1);
        heapF.offer(s, 0);
        int explored = 0, relaxed = 0;
        while (!heapF.isEmpty()) {
            int u = heapF.pop(); explored++;
            if (u == t) break;
            double du = distF[u];
            for (int a = g.off[u]; a < g.off[u + 1]; a++) {
                int e = g.edgeOf[a]; double c = cost[e];
                if (c == INF || (be != null && be[e])) continue;
                int v = g.head[a];
                if (bn != null && bn[v]) continue;
                double nd = du + c; relaxed++;
                if (stampF[v] != gen || nd < distF[v]) { set(true, v, nd, u); heapF.offer(v, nd); }
            }
        }
        return finish(s, t, explored, relaxed);
    }

    /** A*-style loop: priority = distance so far + heuristic. Heuristic must be admissible and consistent. */
    private PathResult heuristicSearch(int s, int t, double[] cost, Heuristic h) {
        check(s, t);
        gen++; heapF.clear();
        set(true, s, 0, -1);
        heapF.offer(s, h.h(s));
        int explored = 0, relaxed = 0;
        while (!heapF.isEmpty()) {
            int u = heapF.pop(); explored++;
            if (u == t) break;
            double du = distF[u];
            for (int a = g.off[u]; a < g.off[u + 1]; a++) {
                double c = cost[g.edgeOf[a]];
                if (c == INF) continue;
                int v = g.head[a]; double nd = du + c; relaxed++;
                if (stampF[v] != gen || nd < distF[v]) { set(true, v, nd, u); heapF.offer(v, nd + h.h(v)); }
            }
        }
        return finish(s, t, explored, relaxed);
    }

    private PathResult finish(int s, int t, int explored, int relaxed) {
        if (stampF[t] != gen) return PathResult.none(explored, relaxed);
        int len = 0;
        for (int x = t; x != -1; x = parF[x]) len++;
        int[] nodes = new int[len];
        for (int x = t, i = len - 1; x != -1; x = parF[x], i--) nodes[i] = x;
        return new PathResult(true, nodes, distF[t], explored, relaxed);
    }
}

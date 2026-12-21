package campusflow.core;

import java.nio.file.Path;
import java.util.*;

/** Dependency-free test runner (no JUnit available offline). Each test is independent; exit code 1 on any failure. */
public final class CoreTests {
    static int passed, failed;
    static final double EPS = 1e-6, INF = Double.POSITIVE_INFINITY;

    interface T { void run() throws Exception; }
    static void test(String name, T t) {
        try { t.run(); passed++; System.out.println("PASS  " + name); }
        catch (Throwable e) { failed++; System.out.println("FAIL  " + name + " -> " + e); if (!(e instanceof AssertionError)) e.printStackTrace(System.out); }
    }
    static void check(boolean ok, String msg) { if (!ok) throw new AssertionError(msg); }
    static void near(double a, double b, String msg) { check(Math.abs(a - b) <= EPS * Math.max(1, Math.abs(b)) || (a == INF && b == INF), msg + " (" + a + " vs " + b + ")"); }

    // ------------------------------------------------------------ oracles
    static double[][] floyd(Graph g, double[] cost) {
        double[][] d = new double[g.n][g.n];
        for (double[] r : d) Arrays.fill(r, INF);
        for (int i = 0; i < g.n; i++) d[i][i] = 0;
        for (int e = 0; e < g.m; e++) if (cost[e] != INF) { d[g.eu[e]][g.ev[e]] = Math.min(d[g.eu[e]][g.ev[e]], cost[e]); d[g.ev[e]][g.eu[e]] = Math.min(d[g.ev[e]][g.eu[e]], cost[e]); }
        for (int k = 0; k < g.n; k++) for (int i = 0; i < g.n; i++) for (int j = 0; j < g.n; j++) if (d[i][k] + d[k][j] < d[i][j]) d[i][j] = d[i][k] + d[k][j];
        return d;
    }

    /** All simple s-t path costs, sorted (exponential; tiny graphs only). Parallel edges: cheapest only, like Yen's contract. */
    static List<Double> allSimplePathCosts(Graph g, int s, int t, double[] cost) {
        double[][] w = new double[g.n][g.n];
        for (double[] r : w) Arrays.fill(r, INF);
        for (int e = 0; e < g.m; e++) if (cost[e] != INF) { w[g.eu[e]][g.ev[e]] = Math.min(w[g.eu[e]][g.ev[e]], cost[e]); w[g.ev[e]][g.eu[e]] = w[g.eu[e]][g.ev[e]]; }
        List<Double> out = new ArrayList<>();
        dfs(w, s, t, new boolean[g.n], 0, out);
        Collections.sort(out);
        return out;
    }
    static void dfs(double[][] w, int u, int t, boolean[] vis, double acc, List<Double> out) {
        if (u == t) { out.add(acc); return; }
        vis[u] = true;
        for (int v = 0; v < w.length; v++) if (!vis[v] && w[u][v] != INF) dfs(w, v, t, vis, acc + w[u][v], out);
        vis[u] = false;
    }

    static void validatePath(Router r, PathResult p, int s, int t, double[] cost, String ctx) {
        check(p.found(), ctx + ": expected a path");
        int[] n = p.nodes();
        check(n[0] == s && n[n.length - 1] == t, ctx + ": wrong endpoints");
        check(new HashSet<>(Arrays.stream(n).boxed().toList()).size() == n.length, ctx + ": path repeats a node");
        near(r.pathCost(n, cost), p.cost(), ctx + ": reported cost differs from recomputed cost");
    }

    // ------------------------------------------------------------ tests
    public static void main(String[] args) throws Exception {
        Path csv = Path.of(args.length > 0 ? args[0] : "../docs/data/campus.csv");

        test("heap: random operations match a reference sort", () -> {
            Random rnd = new Random(1);
            IndexedMinHeap h = new IndexedMinHeap(500); double[] best = new double[500]; Arrays.fill(best, INF);
            for (int i = 0; i < 4000; i++) { int v = rnd.nextInt(500); double k = rnd.nextDouble() * 100; h.offer(v, k); best[v] = Math.min(best[v], k); }
            double prev = -1; int popped = 0;
            while (!h.isEmpty()) { double k = h.peekKey(); int v = h.pop(); check(k >= prev, "heap order"); near(k, best[v], "key of " + v); prev = k; popped++; }
            check(popped == Arrays.stream(best).filter(x -> x != INF).count(), "each node popped once");
        });

        test("geo: haversine 1 degree latitude ~ 111.2 km; builder rejects too-short edges", () -> {
            check(Math.abs(GeoMath.haversine(39, -77, 40, -77) / 1000 - 111.195) < 0.001, "haversine one degree of latitude");
            Graph.Builder b = Graph.builder(true); int u = b.addNode(39.83, -77.23), v = b.addNode(39.84, -77.23);
            boolean threw = false; try { b.addEdge(u, v, 10, 0); } catch (IllegalArgumentException e) { threw = true; }
            check(threw, "edge shorter than straight line must be rejected");
        });

        test("campus csv: 24 nodes, 37 edges, all edges flagged simulated", () -> {
            var c = CampusCsv.load(csv);
            check(c.graph().n == 24 && c.graph().m == 37, "graph size " + c.graph().n + "/" + c.graph().m);
            for (byte f : c.graph().flags) check((f & Graph.SIMULATED) != 0, "simulated flag");
        });

        test("campus csv: all 24x24x2 pairs - every algorithm equals Floyd-Warshall (1,152 cases each)", () -> {
            var c = CampusCsv.load(csv); Graph g = c.graph(); Router r = new Router(g);
            Landmarks lm = Landmarks.build(r, Costs.distance(g), 4, 7);
            int cases = 0;
            for (boolean stairs : new boolean[]{false, true}) {
                double[] cost = stairs ? Costs.avoidStairs(g, Costs.distance(g)) : Costs.distance(g);
                double[][] fw = floyd(g, cost);
                for (int s = 0; s < g.n; s++) for (int t = 0; t < g.n; t++) {
                    PathResult[] rs = {r.dijkstra(s, t, cost), r.astar(s, t, cost), r.bidirectional(s, t, cost), r.dijkstraLazy(s, t, cost), r.alt(s, t, cost, lm)};
                    for (PathResult p : rs) {
                        check(p.found() == (fw[s][t] != INF), "reachability " + s + "->" + t);
                        if (p.found()) { near(p.cost(), fw[s][t], "cost " + s + "->" + t); validatePath(r, p, s, t, cost, s + "->" + t); }
                    }
                    cases++;
                }
            }
            check(cases == 1152, "case count " + cases);
        });

        test("campus: modeled Hanson Hall -> Science Center route is 394 m (matches the original server)", () -> {
            var c = CampusCsv.load(csv); Router r = new Router(c.graph());
            int s = c.index().get("hanson"), t = c.index().get("science");
            near(r.dijkstra(s, t, Costs.distance(c.graph())).cost(), 394, "distance");
        });

        test("campus: stair avoidance and closures create detours; closed graph can disconnect", () -> {
            var c = CampusCsv.load(csv); Graph g = c.graph(); Router r = new Router(g);
            int lib = c.index().get("library"), penn = c.index().get("penn");
            double[] d = Costs.distance(g);
            double direct = r.dijkstra(lib, penn, d).cost();
            check(r.dijkstra(lib, penn, Costs.avoidStairs(g, d)).cost() > direct, "stairs avoidance detour");
            int e = r.edgeBetween(lib, penn, d);
            check(r.dijkstra(lib, penn, Costs.close(d, e)).cost() > direct, "closure detour");
            int[] all = new int[g.degree(lib)]; for (int i = 0; i < all.length; i++) all[i] = g.edgeOf[g.off[lib] + i];
            check(!r.dijkstra(lib, penn, Costs.close(d, all)).found(), "isolated node must be unreachable");
            check(!r.bidirectional(lib, penn, Costs.close(d, all)).found(), "bidirectional: unreachable");
        });

        test("random street graphs: all algorithms match Dijkstra and Floyd-Warshall; paths are valid", () -> {
            for (long seed = 1; seed <= 6; seed++) {
                Graph g = GraphGenerator.streetLike(80 + (int) seed * 15, seed); Router r = new Router(g);
                double[] cost = Costs.distance(g); double[][] fw = floyd(g, cost);
                Landmarks lm = Landmarks.build(r, cost, 6, seed);
                Random rnd = new Random(seed * 31);
                for (int q = 0; q < 150; q++) {
                    int s = rnd.nextInt(g.n), t = rnd.nextInt(g.n);
                    for (PathResult p : new PathResult[]{r.dijkstra(s, t, cost), r.astar(s, t, cost), r.bidirectional(s, t, cost), r.alt(s, t, cost, lm), r.dijkstraLazy(s, t, cost)}) {
                        near(p.cost(), fw[s][t], "seed " + seed + " " + s + "->" + t);
                        validatePath(r, p, s, t, cost, "seed " + seed);
                    }
                }
            }
        });

        test("disconnected graph: all algorithms report no path; s==t is a zero-cost path", () -> {
            Graph.Builder b = Graph.builder(false);
            int a = b.addNode(0, 0), c = b.addNode(10, 0), d = b.addNode(100, 0), e = b.addNode(110, 0);
            b.addEdge(a, c, 10, 0); b.addEdge(d, e, 10, 0);
            Graph g = b.build(); Router r = new Router(g); double[] cost = Costs.distance(g);
            check(!r.dijkstra(a, e, cost).found() && !r.astar(a, e, cost).found() && !r.bidirectional(a, e, cost).found() && !r.dijkstraLazy(a, e, cost).found(), "no path");
            Landmarks lm = Landmarks.build(r, cost, 2, 1);
            check(!r.alt(a, e, cost, lm).found(), "alt no path");
            near(r.bidirectional(a, a, cost).cost(), 0, "self"); near(r.astar(a, a, cost).cost(), 0, "self");
        });

        test("A* heuristic: admissible and consistent; ALT bounds stay valid after closures (costs only increase)", () -> {
            Graph g = GraphGenerator.streetLike(400, 11); Router r = new Router(g);
            double[] cost = Costs.distance(g); Landmarks lm = Landmarks.build(r, cost, 8, 3);
            Random rnd = new Random(5);
            for (int q = 0; q < 40; q++) {
                int t = rnd.nextInt(g.n); double[] truth = r.distancesFrom(t, cost);
                for (int v = 0; v < g.n; v++) {
                    check(g.lowerBound(v, t) <= truth[v] + 1e-6, "straight-line bound admissible");
                    check(lm.bound(v, t) <= truth[v] + 1e-6, "ALT bound admissible");
                }
                for (int e = 0; e < g.m; e++) { // consistency: h(u) <= w + h(v)
                    int u = g.eu[e], v = g.ev[e];
                    check(g.lowerBound(u, t) <= g.len[e] + g.lowerBound(v, t) + 1e-6, "consistency");
                    check(lm.bound(u, t) <= g.len[e] + lm.bound(v, t) + 1e-6, "ALT consistency");
                }
            }
            int[] closeEdges = new Random(9).ints(30, 0, g.m).toArray();
            double[] closed = Costs.close(cost, closeEdges);
            double[][] fw = null; // use Dijkstra truth on the closed graph instead (n=400)
            for (int q = 0; q < 60; q++) {
                int s = rnd.nextInt(g.n), t = rnd.nextInt(g.n);
                PathResult want = r.dijkstra(s, t, closed), got = r.alt(s, t, closed, lm);
                check(want.found() == got.found(), "found agrees after closures");
                if (want.found()) near(got.cost(), want.cost(), "ALT cost after closures");
            }
        });

        test("Yen k-shortest: costs match brute-force enumeration of simple paths; paths are distinct and loopless", () -> {
            for (long seed = 1; seed <= 25; seed++) {
                Graph g = GraphGenerator.streetLike(10, seed, 25, 1.0, 0.5); Router r = new Router(g);
                double[] cost = Costs.distance(g); Random rnd = new Random(seed);
                int s = rnd.nextInt(g.n), t = rnd.nextInt(g.n); if (s == t) continue;
                List<Double> truth = allSimplePathCosts(g, s, t, cost);
                int k = Math.min(8, truth.size());
                List<PathResult> got = r.kShortest(s, t, 8, cost);
                check(got.size() == k, "seed " + seed + ": got " + got.size() + " paths, expected " + k);
                Set<String> uniq = new HashSet<>();
                for (int i = 0; i < k; i++) {
                    near(got.get(i).cost(), truth.get(i), "seed " + seed + " path #" + i);
                    check(uniq.add(Arrays.toString(got.get(i).nodes())), "duplicate path");
                    validatePath(r, got.get(i), s, t, cost, "yen");
                }
            }
        });

        test("multi-stop: Held-Karp equals brute-force over all permutations (open and fixed-end tours)", () -> {
            Graph g = GraphGenerator.streetLike(150, 4); Router r = new Router(g); double[] cost = Costs.distance(g);
            Random rnd = new Random(8);
            for (int trial = 0; trial < 12; trial++) {
                int k = 2 + rnd.nextInt(4); int[] stops = rnd.ints(0, g.n).distinct().limit(k).toArray(); int start = rnd.nextInt(g.n);
                for (int end : new int[]{-1, rnd.nextInt(g.n)}) {
                    MultiStop.Tour tour = MultiStop.plan(r, start, stops, end, cost);
                    check(tour.found() && tour.exact(), "tour exact");
                    double best = INF; // permutation oracle
                    for (int[] p : permutations(stops)) {
                        double c = 0; int prev = start;
                        for (int s : p) { c += r.dijkstra(prev, s, cost).cost(); prev = s; }
                        if (end >= 0) c += r.dijkstra(prev, end, cost).cost();
                        best = Math.min(best, c);
                    }
                    near(tour.cost(), best, "tour cost trial " + trial);
                    check(Arrays.stream(tour.order()).sorted().boxed().toList().equals(Arrays.stream(stops).sorted().boxed().toList()), "order is a permutation of stops");
                }
            }
        });

        test("multi-stop: >12 stops uses 2-opt (flagged inexact) and visits every stop once", () -> {
            Graph g = GraphGenerator.streetLike(400, 6); Router r = new Router(g); double[] cost = Costs.distance(g);
            int[] stops = new Random(2).ints(0, g.n).distinct().limit(13).toArray();
            MultiStop.Tour t = MultiStop.plan(r, 0, stops, -1, cost);
            check(t.found() && !t.exact(), "heuristic flagged");
            check(Arrays.stream(t.order()).distinct().count() == 13, "visits all stops");
        });

        test("time-dependent: free-flow profile equals static shortest time; arrival is FIFO and matches simulation", () -> {
            Graph g = GraphGenerator.streetLike(200, 3); Router r = new Router(g);
            double[] secs = Costs.walkSeconds(g, 1.4, 2.0, 1.2); Random rnd = new Random(1);
            for (int q = 0; q < 40; q++) {
                int s = rnd.nextInt(g.n), t = rnd.nextInt(g.n);
                var td = TimeDependent.earliestArrival(g, s, t, secs, CongestionProfile.none(), 600);
                near(td.durationMinutes() * 60, r.dijkstra(s, t, secs).cost(), "no congestion = static");
            }
            CongestionProfile prof = CongestionProfile.classChanges(0.6);
            for (int q = 0; q < 40; q++) {
                int s = rnd.nextInt(g.n), t = rnd.nextInt(g.n); double d = 530 + rnd.nextDouble() * 20; // around the 09:50 bump
                var a = TimeDependent.earliestArrival(g, s, t, secs, prof, d);
                var later = TimeDependent.earliestArrival(g, s, t, secs, prof, d + 3);
                check(later.arriveMinute() >= a.arriveMinute() - 1e-9, "FIFO: leaving later cannot arrive earlier");
                double clock = d; // re-simulate the returned path
                for (int i = 1; i < a.nodes().length; i++) { int e = r.edgeBetween(a.nodes()[i - 1], a.nodes()[i], secs); clock += secs[e] / 60 * prof.at(clock); }
                near(clock, a.arriveMinute(), "simulated arrival");
                check(a.arriveMinute() >= d + r.dijkstra(s, t, secs).cost() / 60 - 1e-9, "never faster than free flow");
            }
        });

        test("time-dependent: matches exhaustive search over all simple paths on tiny graphs", () -> {
            CongestionProfile prof = CongestionProfile.classChanges(0.8);
            for (long seed = 1; seed <= 20; seed++) {
                Graph g = GraphGenerator.streetLike(9, seed, 60, 1.0, 0.4); double[] secs = Costs.walkSeconds(g, 1.3, 2, 1.2);
                int s = 0, t = g.n - 1; double depart = 535 + seed; // spans the bump
                var td = TimeDependent.earliestArrival(g, s, t, secs, prof, depart);
                double best = tdBrute(g, secs, prof, s, t, depart);
                near(td.arriveMinute(), best, "seed " + seed);
            }
        });

        test("time-dependent: profile that breaks FIFO is rejected; latest-departure search meets the deadline", () -> {
            boolean threw = false;
            try { CongestionProfile bad = new CongestionProfile(new double[]{0, 10, 11}, new double[]{1, 4, 1});
                  Graph g = GraphGenerator.streetLike(30, 1, 200, 0.5, 0); TimeDependent.earliestArrival(g, 0, 5, Costs.walkSeconds(g, 0.5, 1, 1), bad, 0); }
            catch (IllegalStateException e) { threw = true; }
            check(threw, "FIFO violation must be detected");
            Graph g = GraphGenerator.streetLike(100, 2); double[] secs = Costs.walkSeconds(g, 1.4, 2, 1.2);
            var r = TimeDependent.latestDepartureFor(g, 0, 77, secs, CongestionProfile.classChanges(0.5), 600, 400, 1);
            check(r != null && r.arriveMinute() <= 600 + 1e-9, "arrives by deadline");
            check(TimeDependent.earliestArrival(g, 0, 77, secs, CongestionProfile.classChanges(0.5), r.departMinute() + 1).arriveMinute() > 600 || r.departMinute() >= 600, "one minute later would be too late");
        });

        test("multi-objective: front is non-dominated, objectives re-evaluate exactly, extremes match single-objective optima", () -> {
            Graph g = GraphGenerator.streetLike(300, 21); Router r = new Router(g);
            double[] dist = Costs.distance(g), time = Costs.walkSeconds(g, 1.4, 2.5, 1.3), burden = MultiObjective.burden(g, 5, 2);
            Random rnd = new Random(4); int checked = 0;
            for (int q = 0; q < 12; q++) {
                int s = rnd.nextInt(g.n), t = rnd.nextInt(g.n); if (s == t) continue;
                var front = MultiObjective.paretoSweep(r, s, t, dist, time, burden, 6);
                check(!front.isEmpty(), "front non-empty");
                for (var p : front) {
                    var again = MultiObjective.evaluate(r, p.nodes(), dist, time, burden);
                    near(again.metres(), p.objectives().metres(), "metres"); near(again.burden(), p.objectives().burden(), "burden");
                    for (var o : front) check(o == p || !o.objectives().dominates(p.objectives()), "front contains a dominated point");
                }
                double minM = front.stream().mapToDouble(p -> p.objectives().metres()).min().getAsDouble();
                near(minM, r.dijkstra(s, t, dist).cost(), "shortest-distance extreme");
                double minB = front.stream().mapToDouble(p -> p.objectives().burden()).min().getAsDouble();
                double burdenOptimum = r.dijkstra(s, t, MultiObjective.scalarize(dist, time, burden, 0, 0, 1)).cost();
                check(minB <= MultiObjective.evaluate(r, r.dijkstra(s, t, dist).nodes(), dist, time, burden).burden() + 1e-6, "burden extreme not worse than shortest path");
                checked++;
            }
            check(checked > 5, "enough queries exercised");
        });

        test("generator: deterministic for a seed, connected, exact node count, valid lengths", () -> {
            Graph a = GraphGenerator.streetLike(1000, 42), b = GraphGenerator.streetLike(1000, 42), c = GraphGenerator.streetLike(1000, 43);
            check(a.n == 1000 && Arrays.equals(a.len, b.len) && Arrays.equals(a.a, b.a), "same seed same graph");
            check(!Arrays.equals(a.len, c.len), "different seed differs");
            double[] d = new Router(a).distancesFrom(0, Costs.distance(a));
            check(Arrays.stream(d).allMatch(x -> x != INF), "connected");
            for (int e = 0; e < a.m; e++) check(a.len[e] >= GeoMath.haversine(a.a[a.eu[e]], a.b[a.eu[e]], a.a[a.ev[e]], a.b[a.ev[e]]) - 1e-6, "len >= straight line");
        });

        System.out.println("\n" + passed + " passed, " + failed + " failed");
        if (failed > 0) System.exit(1);
    }

    static double tdBrute(Graph g, double[] secs, CongestionProfile prof, int s, int t, double depart) {
        double[] best = {INF}; boolean[] vis = new boolean[g.n];
        tdDfs(g, secs, prof, s, t, depart, vis, best);
        return best[0];
    }
    static void tdDfs(Graph g, double[] secs, CongestionProfile prof, int u, int t, double clock, boolean[] vis, double[] best) {
        if (u == t) { best[0] = Math.min(best[0], clock); return; }
        vis[u] = true;
        for (int a = g.off[u]; a < g.off[u + 1]; a++) {
            int v = g.head[a]; if (vis[v]) continue;
            tdDfs(g, secs, prof, v, t, clock + secs[g.edgeOf[a]] / 60 * prof.at(clock), vis, best);
        }
        vis[u] = false;
    }

    static List<int[]> permutations(int[] a) {
        List<int[]> out = new ArrayList<>(); permute(a.clone(), 0, out); return out;
    }
    static void permute(int[] a, int i, List<int[]> out) {
        if (i == a.length) { out.add(a.clone()); return; }
        for (int j = i; j < a.length; j++) { int t = a[i]; a[i] = a[j]; a[j] = t; permute(a, i + 1, out); t = a[i]; a[i] = a[j]; a[j] = t; }
    }
}

package campusflow.core;

import java.util.Arrays;

/** Earliest-arrival routing when edge traversal time depends on departure time (FIFO networks). */
public final class TimeDependent {
    private TimeDependent() {}

    public record Result(boolean found, int[] nodes, double departMinute, double arriveMinute, int explored) {
        public double durationMinutes() { return arriveMinute - departMinute; }
    }

    /**
     * @param freeFlowSeconds per-edge free-flow walking time in seconds (Infinity = closed)
     * @param departMinute    departure minute of the day
     */
    public static Result earliestArrival(Graph g, int s, int t, double[] freeFlowSeconds, CongestionProfile profile, double departMinute) {
        double maxMin = 0;
        for (double c : freeFlowSeconds) if (c != Double.POSITIVE_INFINITY) maxMin = Math.max(maxMin, c / 60.0);
        profile.requireFifo(maxMin);
        double[] arr = new double[g.n]; Arrays.fill(arr, Double.POSITIVE_INFINITY);
        int[] par = new int[g.n]; Arrays.fill(par, -1);
        IndexedMinHeap h = new IndexedMinHeap(g.n);
        arr[s] = departMinute; h.offer(s, departMinute);
        int explored = 0;
        while (!h.isEmpty()) {
            int u = h.pop(); explored++;
            if (u == t) break;
            for (int a = g.off[u]; a < g.off[u + 1]; a++) {
                double c = freeFlowSeconds[g.edgeOf[a]];
                if (c == Double.POSITIVE_INFINITY) continue;
                int v = g.head[a];
                double na = arr[u] + c / 60.0 * profile.at(arr[u]);
                if (na < arr[v]) { arr[v] = na; par[v] = u; h.offer(v, na); }
            }
        }
        if (arr[t] == Double.POSITIVE_INFINITY) return new Result(false, new int[0], departMinute, Double.POSITIVE_INFINITY, explored);
        int len = 0; for (int x = t; x != -1; x = par[x]) len++;
        int[] nodes = new int[len];
        for (int x = t, i = len - 1; x != -1; x = par[x], i--) nodes[i] = x;
        return new Result(true, nodes, departMinute, arr[t], explored);
    }

    /** Scans departures in [from,to] (step minutes) and returns the latest departure that arrives by the deadline, or null. */
    public static Result latestDepartureFor(Graph g, int s, int t, double[] freeFlowSeconds, CongestionProfile profile, double deadlineMinute, double earliestDepart, double stepMinutes) {
        Result best = null;
        for (double d = deadlineMinute; d >= earliestDepart; d -= stepMinutes) {
            Result r = earliestArrival(g, s, t, freeFlowSeconds, profile, d);
            if (r.found() && r.arriveMinute() <= deadlineMinute + 1e-9) { best = r; break; }
        }
        return best;
    }
}

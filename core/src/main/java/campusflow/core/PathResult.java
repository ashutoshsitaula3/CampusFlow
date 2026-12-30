package campusflow.core;

import java.util.Arrays;

/** Result of one shortest-path query. {@code explored} counts nodes settled (popped with final distance). */
public record PathResult(boolean found, int[] nodes, double cost, int explored, int relaxed) {
    public static PathResult none(int explored, int relaxed) { return new PathResult(false, new int[0], Double.POSITIVE_INFINITY, explored, relaxed); }
    @Override public String toString() { return found ? "cost=" + cost + " nodes=" + Arrays.toString(nodes) + " explored=" + explored : "no path"; }
}

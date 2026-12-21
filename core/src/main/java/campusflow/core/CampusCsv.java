package campusflow.core;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Loader for the original schematic dataset (docs/data/campus.csv). Coordinates are illustrative pixels
 * converted to planar "metres" with the original 0.65 scale factor; every edge is flagged SIMULATED.
 */
public final class CampusCsv {
    private CampusCsv() {}
    public static final double SCALE = 0.65;

    public record Campus(Graph graph, List<String> ids, List<String> names, List<String> categories, Map<String, Integer> index) {}

    public static Campus load(Path path) throws IOException {
        Graph.Builder b = Graph.builder(false);
        List<String> ids = new ArrayList<>(), names = new ArrayList<>(), cats = new ArrayList<>();
        List<double[]> xy = new ArrayList<>();
        Map<String, Integer> idx = new HashMap<>();
        List<String[]> edges = new ArrayList<>();
        for (String line : Files.readAllLines(path)) {
            line = line.trim();
            if (line.isEmpty() || line.startsWith("#")) continue;
            String[] r = line.split(",", -1);
            if (r[0].equals("node") && r.length == 6) {
                if (idx.containsKey(r[1])) throw new IllegalArgumentException("duplicate node " + r[1]);
                double x = Double.parseDouble(r[4]) * SCALE, y = Double.parseDouble(r[5]) * SCALE;
                idx.put(r[1], b.addNode(x, y)); xy.add(new double[]{x, y});
                ids.add(r[1]); names.add(r[2]); cats.add(r[3]);
            } else if (r[0].equals("edge") && r.length == 5) edges.add(r);
            else throw new IllegalArgumentException("bad row: " + line);
        }
        for (String[] r : edges) {
            Integer u = idx.get(r[1]), v = idx.get(r[2]);
            if (u == null || v == null) throw new IllegalArgumentException("unknown node in edge " + r[1] + "," + r[2]);
            double mult = Double.parseDouble(r[3]);
            int flags = Graph.SIMULATED | (r[4].equals("stairs") ? Graph.STAIRS : 0);
            double[] p = xy.get(u), q = xy.get(v);
            b.addEdge(u, v, Math.ceil(Math.hypot(p[0] - q[0], p[1] - q[1]) * mult), flags); // same rule as the original server
        }
        return new Campus(b.build(), List.copyOf(ids), List.copyOf(names), List.copyOf(cats), Map.copyOf(idx));
    }
}

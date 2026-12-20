import java.util.*;

public class CampusFlow {
    private final Map<String, Map<String, Integer>> graph = new LinkedHashMap<>();
    public void connect(String a, String b, int meters) {
        if (meters < 0) throw new IllegalArgumentException("Negative distance");
        graph.computeIfAbsent(a, k -> new LinkedHashMap<>()).put(b, meters);
        graph.computeIfAbsent(b, k -> new LinkedHashMap<>()).put(a, meters);
    }
    public String route(String start, String end) {
        if (!graph.containsKey(start) || !graph.containsKey(end)) throw new IllegalArgumentException("Unknown building");
        Map<String, Long> dist = new HashMap<>();
        Map<String, String> prev = new HashMap<>();
        Set<String> visited = new HashSet<>();
        dist.put(start, 0L);
        while (true) {
            String u = null;
            long best = Long.MAX_VALUE;
            for (String v : graph.keySet()) {
                long d = dist.getOrDefault(v, Long.MAX_VALUE);
                if (!visited.contains(v) && d < best) { u = v; best = d; }
            }
            if (u == null) return "No route available";
            if (u.equals(end)) break;
            visited.add(u);
            for (Map.Entry<String, Integer> edge : graph.get(u).entrySet()) {
                String v = edge.getKey();
                long candidate = best + edge.getValue();
                if (candidate < dist.getOrDefault(v, Long.MAX_VALUE)) {
                    dist.put(v, candidate); prev.put(v, u);
                }
            }
        }
        LinkedList<String> path = new LinkedList<>();
        for (String v = end; v != null; v = prev.get(v)) path.addFirst(v);
        long meters = dist.get(end);
        return String.join(" -> ", path) + " | " + meters + " m | " + (long)Math.ceil(meters / 80.0) + " min";
    }
    public static void main(String[] args) {
        CampusFlow app = new CampusFlow();
        app.connect("Hanson Hall", "Library", 420);
        app.connect("Hanson Hall", "Dining Hall", 210);
        app.connect("Library", "Science Center", 210);
        app.connect("Dining Hall", "Science Center", 260);
        Scanner scanner = new Scanner(System.in);
        System.out.println("CampusFlow — simulated campus distances");
        System.out.println(app.graph.keySet());
        System.out.print("Start: "); String start = scanner.nextLine();
        System.out.print("Destination: "); String end = scanner.nextLine();
        try { System.out.println(app.route(start, end)); }
        catch (IllegalArgumentException e) { System.out.println(e.getMessage()); }
    }
}

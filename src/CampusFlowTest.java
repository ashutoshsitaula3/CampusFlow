public class CampusFlowTest {
    public static void main(String[] args) {
        CampusFlow g = new CampusFlow();
        g.connect("A", "B", 100); g.connect("B", "C", 50); g.connect("A", "C", 300); g.connect("D", "E", 10);
        if (!g.route("A", "C").equals("A -> B -> C | 150 m | 2 min")) throw new AssertionError("Shortest path");
        if (!g.route("A", "A").equals("A | 0 m | 0 min")) throw new AssertionError("Same node");
        if (!g.route("A", "D").equals("No route available")) throw new AssertionError("Disconnected graph");
        try { g.route("A", "Z"); throw new AssertionError("Unknown node"); } catch (IllegalArgumentException expected) {}
        System.out.println("All four tests passed.");
    }
}

package campusflow.api;

import campusflow.core.Graph;
import campusflow.core.Router;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.util.*;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

@Component
final class Campus {
    record Node(String id, String name, double lat, double lon) {}
    record Edge(String a, String b, double metres, String kind) {}
    record Dataset(List<Node> nodes, List<Edge> edges, String attribution) {}
    record Route(double metres, List<String> path, int explored, String attribution) {}

    private final Dataset data;
    private final Map<String, Integer> index = new HashMap<>();
    private final Graph graph;

    Campus(ObjectMapper mapper) throws IOException {
        try (var in = new ClassPathResource("gettysburg-osm.json").getInputStream()) {
            data = mapper.readValue(in, Dataset.class);
        }
        var builder = Graph.builder(true);
        for (var node : data.nodes()) {
            index.put(node.id(), builder.addNode(node.lat(), node.lon()));
        }
        for (var edge : data.edges()) {
            builder.addEdge(index.get(edge.a()), index.get(edge.b()), edge.metres(),
                edge.kind().equals("stairs") ? Graph.STAIRS : 0);
        }
        graph = builder.build();
    }

    List<Node> destinations() {
        return data.nodes().stream().filter(n -> !n.name().isBlank()).toList();
    }

    Optional<Route> route(String from, String to) {
        if (!index.containsKey(from) || !index.containsKey(to)) return Optional.empty();
        // A Router holds mutable search buffers. Only the graph is shared across requests.
        var result = new Router(graph).astar(index.get(from), index.get(to), graph.len);
        if (!result.found()) return Optional.empty();
        return Optional.of(new Route(result.cost(), Arrays.stream(result.nodes())
            .mapToObj(i -> data.nodes().get(i).id()).toList(), result.explored(), data.attribution()));
    }
}

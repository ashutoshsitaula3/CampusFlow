# CampusFlow architecture

## Design goals

- Keep the shortest-path implementation independent of the UI.
- Use one shared, inspectable CSV as the graph data contract.
- Support both static hosting and a Java-backed local service.
- Treat route restrictions as edge filtering, not as claims about real-world accessibility.

## Graph model

Each vertex is a destination or junction with an ID and schematic point (x, y). An undirected edge contains a kind and a positive multiplier. The weight is:

```text
ceil(0.65 × euclidean_distance(a, b) × multiplier)
```

Multipliers are at least 1; weights are integer modeled metres. Routes are sequences of node IDs. The graph is an adjacency list: O(V + E) memory.

## Search

Dijkstra and A* both maintain a distance map, predecessor map, visited set and min-priority queue. When a better cost to a neighbor is found, a new queue entry is pushed. Stale entries are ignored when removed. The predecessor map permits route reconstruction once the goal is removed from the queue.

Dijkstra orders by g(n), the shortest known cost from the start. A* orders by g(n) + h(n), where h(n) is schematic straight-line distance × 0.65. Each edge costs at least the scaled straight-line distance, so by the triangle inequality h(n) cannot overestimate the remaining route cost and is consistent. Removing edges for stairs or closures preserves that property. Both searches therefore produce an optimal route for the model.

Binary-heap queue operations are O(log E) with lazy duplicate entries. With a sparse graph the runtime is commonly described as O((V + E) log V); for this implementation the conservative bound is O((V + E) log E). Space is O(V + E), including possible duplicate queue entries.

The browser and Java engines use different tie-breaking orders for equal priorities. The shortest cost is invariant, but selected equally optimal paths and expansion counts may differ. The interface does not assert A* always wins; it compares actual expansions for the current request.

## API and frontend

The Java 21 source launcher starts a dependency-free HTTP server using the JDK's HTTP module. It loads the graph once at startup and reuses immutable adjacency lists. A request allocates its own search state; virtual threads handle independent HTTP requests. The default bind address is loopback.

The frontend immediately computes a local route, then reads Java comparison results if the health endpoint reports a compatible service. A monotonic request ID prevents older responses overriding newer selections. The same path options apply to the schedule UI.

The frontend schedules travel by sorting arrival times and routing from the preceding stop. It subtracts walk time and a five-minute buffer. It does not model event durations or conflicts; verify a schedule manually. A zero-distance route is valid.

## Security and privacy

The static server limits paths to the public directory; API operations are GET-only, reject unknown input, and avoid reflecting user-supplied text in errors. Local schedule data stays in the browser. The project is a local prototype, not a hardened internet-facing server; production hosting should use TLS, request limits, observability and security review. No location permission or tracking is required.

## Testing strategy

The shortest-path engines are tested against each other and checked for valid reconstructed paths. Dijkstra is an oracle for A* on the modeled network. Independent targeted tests check expected direct-route detours, endpoint identity, disconnection, invalid input and schedule ordering. HTTP tests additionally validate status codes, static delivery and cross-language cost agreement. The tests establish correctness on the specified graph, not real-world accuracy or production-scale performance.

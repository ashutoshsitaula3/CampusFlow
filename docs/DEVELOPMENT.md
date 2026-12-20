# Developer guide

## Walk through the system

1. Read `docs/data/campus.csv`. Add a synthetic junction and two edges, run the tests, and inspect the resulting route.
2. Trace `shortestPath` in `docs/engine.js`. Print the queue, distances and predecessors for a three-node example. Explain why a stale entry must be skipped.
3. Trace `Graph.route` in `backend/CampusFlowServer.java`. Compare the Java PriorityQueue with the JavaScript binary heap.
4. Start the Java application and request `/api/route?start=hanson&end=science` in a browser. Change the algorithm or speed and inspect the JSON response.
5. Make an independent feature: add a route-cost unit test, support another modeled constraint, or add valid schedule conflict handling.
6. Submit your change as a branch and pull request. Run all suites and document the design decision.

## Interview prompts

- What is the graph representation? Why not an adjacency matrix here?
- Why is A*'s heuristic admissible? Can it ever overestimate?
- What happens when the selected destination is disconnected?
- Why might A* expand fewer nodes yet return the same cost?
- What is the worst-case time and space complexity of the implementation?
- How does the interface avoid stale asynchronous responses?
- How would you replace synthetic data with real campus geometry?
- What changes would be necessary before launching to actual students?
- Why is the static demo usable even without the Java backend?
- How would you test accessibility constraints responsibly?

Use the project as a foundation for hands-on practice. Be prepared to explain the work you personally understand, changed, tested, and maintained.

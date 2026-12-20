# CampusFlow

A Java campus navigation prototype inspired by Gettysburg College. It models buildings as a weighted graph and uses Dijkstra's algorithm to find shortest routes.

## Run locally
Requires Java 8 or newer.

```sh
javac -d out src/*.java
java -cp out CampusFlow
java -cp out CampusFlowTest
```

## Current features
- Undirected weighted graph
- Shortest path calculation and route reconstruction
- Estimated walking time at 80 meters per minute
- Four automated test cases

Distances are illustrative, not surveyed campus data. Not intended for real navigation.

## Roadmap
- Verified campus paths and accessibility information
- Priority-queue Dijkstra and A* benchmarking
- REST API and interactive web map
- Schedule-aware navigation

## Development status
Initial command-line prototype, created with AI assistance. Future work will focus on verifying data, improving algorithms, and deploying a web interface.

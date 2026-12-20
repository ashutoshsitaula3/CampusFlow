# CampusFlow

[![CampusFlow CI](https://github.com/ashutoshsitaula3/CampusFlow/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/ashutoshsitaula3/CampusFlow/actions/workflows/ci.yml)

**[Launch the live demo →](https://ashutoshsitaula3.github.io/CampusFlow/)** · [Source code](https://github.com/ashutoshsitaula3/CampusFlow)

**Campus route planning, schedule-aware navigation, and shortest-path exploration.**

CampusFlow is an independent engineering prototype inspired by Gettysburg College. It models a campus as a weighted, undirected graph and makes routing decisions visible: choose a start and destination, adjust walking pace and path constraints, compare Dijkstra versus A*, and build a day of timed stops.

## Features

| Feature | Implementation |
| --- | --- |
| Interactive route planner | Responsive campus schematic with 14 named destinations, 10 junctions and 37 undirected edges |
| Shortest-path routing | Priority-queue Dijkstra and A* using an admissible Euclidean heuristic |
| Dynamic constraints | Simulated stair avoidance and an illustrative path closure |
| Day planner | Sorted class or appointment stops, inferred walk durations and five-minute departure buffer |
| Algorithm lab | Shortest distance and expanded-node counts for both searches |
| Java REST API | Dependency-free Java 21 HTTP server with route, comparison and health endpoints |
| Static demo | Browser-side graph engine with the same dataset; works without a server |
| Persistence | On-device local storage for scheduled stops; no remote user data |
| Quality | Java and JavaScript regression suites plus HTTP integration tests |

> **Dataset scope:** The locations are named after actual campus buildings. The schematic, edge distances, stairs, closures, and estimated walking times are synthetic and unverified. It is not a GPS navigation or accessibility service, and is not affiliated with Gettysburg College.

## Example: Hanson Hall → Science Center

In the browser demo, Dijkstra and A* both find a modeled 394 m route. Dijkstra expands 20 nodes; A* expands 6 (70% fewer on this specific example). This is a search-effort comparison, not a universal performance or real-world travel claim.

## Quick start

### Full-stack mode (recommended)

Requires Java 21+ and a modern browser. No external Java dependencies.

```bash
git clone https://github.com/ashutoshsitaula3/CampusFlow.git
cd CampusFlow
java backend/CampusFlowServer.java
```

Open <http://127.0.0.1:8080>. The interface detects and uses the Java API automatically.

### Static demo

Serve the `docs/` directory from any static host, or from the repository root:

```bash
python3 -m http.server 8000 --directory docs
```

Open <http://127.0.0.1:8000>. The browser performs routing locally. The [public GitHub Pages demo](https://ashutoshsitaula3.github.io/CampusFlow/) serves this directory directly; the Java server is not deployed there.

### Container

```bash
docker build -t campusflow .
docker run --rm -p 127.0.0.1:8080:8080 campusflow
```

## Architecture

```mermaid
flowchart LR
    UI["Campus planner UI"] --> Local["Browser routing engine"]
    UI --> API["Java HTTP API"]
    API --> Java["Java routing engine"]
    Local --> Data["Shared campus graph CSV"]
    Java --> Data
    UI --> Storage["Local schedule storage"]
```

- [Architecture and algorithm design](docs/ARCHITECTURE.md)
- [Dataset provenance and limitations](docs/DATA.md)
- [Developer guide and interview practice](docs/DEVELOPMENT.md)

### API examples

| Endpoint | Purpose |
| --- | --- |
| `GET /api/health` | Service and graph status |
| `GET /api/route?start=hanson&end=science&algorithm=astar` | Shortest route |
| `GET /api/compare?start=hanson&end=science` | Compare A* and Dijkstra |

Optional query parameters: `speed` (30–150 m/min), `avoidStairs` (true/false), and `closed` (comma-separated edge keys, e.g. `j2:j5`). Invalid routes return HTTP 400; unreachable routes return a valid result with `found: false`.

## Testing

Requires Java 21+ and Node.js 20+.

```bash
java backend/CampusFlowServer.java --test
npm test
# Start Java server in a separate terminal, then:
npm run test:api
```

The Java and JavaScript regression suites each compare route outcomes for 24 × 24 ordered node pairs under both stairs settings (1,152 comparisons per engine). Additional cases check unreachable routes, route reconstruction, input rejection, closure constraints and schedule calculations. HTTP integration tests verify responses and Java/browser cost agreement.

## Project layout

```text
backend/                 Java route engine and HTTP server
docs/                    Static web dashboard and technical notes
docs/data/campus.csv     Shared graph model
tests/                   Node.js unit and API integration tests
src/                     Original command-line prototype (v0.1)
.github/workflows/       Automated CI configuration
```

## Next milestones

- Survey public pedestrian paths, surface types and distances; document verification dates.
- Import a geo-referenced pedestrian network with appropriate data attribution.
- Define proper accessibility parameters with campus accessibility staff.
- Add robust schedule conflict handling, optional calendar import and independently tested persistence.
- Benchmark search on much larger generated graphs; evaluate latency and memory.
- Deploy the Java service separately from the static frontend with monitoring and rate limits.

CampusFlow prioritizes testable routing logic and transparent data assumptions over an inaccurate claim of real-world turn-by-turn navigation.

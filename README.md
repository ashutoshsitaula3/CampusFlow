# CampusFlow

[![CampusFlow CI](https://github.com/ashutoshsitaula3/CampusFlow/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/ashutoshsitaula3/CampusFlow/actions/workflows/ci.yml)

[**Open the planner**](https://ashutoshsitaula3.github.io/CampusFlow/) · [Campus dataset](web/public/datasets/gettysburg-osm.json) · [Developer guide](docs/HANDOFF.md)

Can you make it from Hanson Hall to the Science Center before class? CampusFlow plans walks between 18 Gettysburg College destinations, checks class schedules for tight transitions and lets you step through the algorithms behind each route.

Try the default College Union Building → Pennsylvania Hall walk, then open **Algorithms** and compare the search area for Dijkstra and A*. Under **Schedule**, import an iCalendar file or add two classes. The planner estimates when to leave at your walking pace.

Independent student project. The college has not endorsed or surveyed these routes.

## Where should we meet?

[Try Meet](https://ashutoshsitaula3.github.io/CampusFlow/?view=meet) with two to five walkers. For a noon meetup from Hanson Hall and the Science Center at 80 m/min, **Longest walk** recommends Musselman Library. Both walkers should leave by 11:56. Switch to **Group total** to see whether a different spot saves time overall.

Each walker can set a pace. The planner runs Dijkstra once per walker, then ranks the buildings everyone can reach, including starting buildings. It breaks ties using the other objective. Path closures apply to everyone, and you can exclude mapped stairs. Select a building to compare routes and copy departure times. Estimates assume outdoor travel only. Building hours and step-free access are unverified.

![Two walking routes meet at Musselman Library](docs-assets/meet.png)

## Check a prediction on foot

[Open the 30-walk study](https://ashutoshsitaula3.github.io/CampusFlow/?view=study) to track ten walks on each of three routes. Selecting a route sets its endpoints and the model pace of 80 m/min. The study summary groups measurements by direction and omits individual trip timestamps.

Choose **Download report** after saving a walk. Once a route has ten measurements, the report tests whether a correction learned from walks 1–5 reduces prediction error on walks 6–10. The [study method](docs/WALK_TEST.md#automatic-comparison) explains how to interpret the comparison.

In [Route](https://ashutoshsitaula3.github.io/CampusFlow/), choose a walk on the Gettysburg College map and tap **Start walk timer** at the entrance. Tap **Finish walk** on arrival, then **Save measurement**. Open **Timing accuracy** to compare estimates with elapsed times, review repeated walks on one path or export the results as CSV.

The timer uses the device clock without GPS tracking. Measurements stay in your browser. **Log this walk** saves a plan separately and never affects accuracy. The [field test guide](docs/WALK_TEST.md) explains how to collect and interpret observations. No campus timing results are claimed here.

## [Explore a five-minute walk](https://ashutoshsitaula3.github.io/CampusFlow/?view=reach)

Start at the College Union Building. With five minutes at 80 m/min, **11 of 17** other destinations are in range. Choose **Try biggest detour** and the model predicts the Dining Center walk changes from **3:38 to 5:01**. Select **Largest change** to compare the two paths. This is a hypothetical closure and the times are estimates.

![Walking time rings and reachable path segments on the campus map](docs-assets/reach.png)

The [Reach engine](web/src/engine/reach.ts) runs Dijkstra from one building and traces the part of each path reachable from either end. It keeps gaps in long edges and follows mapped bends. Changing the time slider reuses the distances. Closing a path recomputes them.

For each eligible single closure, the simulator sums extra distance across all destinations, giving each one equal weight. It skips estimated building connectors, paths that cannot lie on a shortest route, and closures that disconnect a building. The [exhaustive test](web/tests/reach.test.ts) checks the result against every eligible edge. Automatic ranking is limited to graphs with at most 800 vertices and 800 edges. Manual closures work independently.

## Route planner

![Route planner, light theme](docs-assets/route-light.png)

| Dark theme | Algorithm lab |
|---|---|
| ![Route planner, dark theme](docs-assets/route-dark.png) | ![Stepping through A*](docs-assets/algorithms.png) |

## What is in this repository

| Part | Where | State |
|---|---|---|
| React and TypeScript planner | `web/` | Offline PWA with route comparison, errands, weekly schedules and an algorithm visualizer |
| Java 21 algorithms | `core/`, `benchmarks/` | Dependency-free graph library and reproducible benchmarks |
| Optional Spring Boot API | `service/`, `compose.yaml` | Java routing and indexed PostGIS proximity search with Flyway migrations |
| Original planner | `docs/`, `backend/` | [Version 1](https://ashutoshsitaula3.github.io/CampusFlow/v1/) and its Java HTTP server |

## Map coverage and privacy

The default graph has **260 nodes and 332 edges**. It includes 314 pedestrian path segments from [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) and 18 estimated building connections. The geographic database is available under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The Data tab lets you download the dataset or switch to the 24-node simulated graph.

Building links use a mapped entrance or representative point and a nearby graph vertex. They can cross obstacles. **No paths have been surveyed by this project.** Stair and wheelchair tags are missing in this extract. A route with no mapped stairs may still have steps. Congestion estimates use a time-of-day model.

Routes, schedules, favourites and history stay in the browser. Location is optional and used on the device to suggest a starting building. Clearing site storage removes saved plans. The public planner never needs the optional API.

## Algorithms (`core/`, mirrored in `web/src/engine/`)

| Algorithm | Notes |
|---|---|
| Dijkstra | Two variants: `java.util.PriorityQueue` with lazy deletion, and an indexed binary heap with decrease-key |
| A* | Haversine lower bound scaled per cost vector. Edge lengths are checked at build time to be at least the straight-line distance, so the heuristic stays admissible |
| Bidirectional Dijkstra | Stops when the two frontiers' top keys sum to at least the best meeting cost |
| ALT | A* with landmark lower bounds (16 landmarks, preprocessed once per graph) |
| K shortest paths | Yen's algorithm (loopless) |
| Multi-stop | Held-Karp dynamic programming, exact up to 12 stops; 2-opt local search beyond that (not guaranteed optimal) |
| Time-dependent | Earliest-arrival Dijkstra with a FIFO check on the cost functions |
| Multi-objective | Weighted-sum sweep. It finds only the supported points of the Pareto front, not the whole front |

Graphs are stored in compressed sparse row (CSR) arrays. Correctness is tested against independent oracles: Floyd-Warshall for distances, brute force for multi-stop. The web engine is checked against golden fixtures generated by the Java core, and CI fails if the fixtures drift.

## Benchmarks

Measured, not estimated. Reproduce with `core/run-benchmark.sh`; raw output is in [`benchmarks/results/`](benchmarks/results) (`results.json`, `results.md`, and a second run, `results.rerun.json`).

![Median query time and settled nodes](benchmarks/results/benchmark.svg)

Random source/target pairs on seeded synthetic street-like graphs (seed 20260101), measured 2026-12-19 on a 2-vCPU Xeon at 2.1 GHz, Java 21.0.13.1, 1536 MB heap. 200 queries per set (100 at 100,000 nodes), 5 rounds.

| Nodes | Algorithm | Median µs | Settled (mean) | Wrong answers |
|--:|---|--:|--:|--:|
| 1,000 | Dijkstra, lazy PQ | 88.4 | 508 | 0/200 |
| 1,000 | Dijkstra, indexed heap | 67.6 | 508 | 0/200 |
| 1,000 | A* | 35.2 | 183 | 0/200 |
| 1,000 | Bidirectional | 45.8 | 329 | 0/200 |
| 1,000 | ALT | 26.1 | 37 | 0/200 |
| 10,000 | Dijkstra, lazy PQ | 647.0 | 4,750 | 0/200 |
| 10,000 | Dijkstra, indexed heap | 576.4 | 4,750 | 0/200 |
| 10,000 | A* | 327.5 | 1,605 | 0/200 |
| 10,000 | Bidirectional | 507.4 | 3,201 | 0/200 |
| 10,000 | ALT | 67.9 | 205 | 0/200 |
| 100,000 | Dijkstra, lazy PQ | 15,214.6 | 56,768 | 0/100 |
| 100,000 | Dijkstra, indexed heap | 13,116.2 | 56,768 | 0/100 |
| 100,000 | A* | 5,028.8 | 19,228 | 0/100 |
| 100,000 | Bidirectional | 8,382.1 | 38,294 | 0/100 |
| 100,000 | ALT | 791.9 | 2,177 | 0/100 |

ALT preprocessing with 16 landmarks took 8 ms, 26 ms and 299 ms at the three sizes, and holds 0.1, 1.3 and 12.8 MB. `results.md` also lists p95 latency, allocation per query, local-pair queries and feature timings.

How to read these numbers:

- They come from generated graphs. They say nothing about how a real campus graph would behave.
- The VM is shared. Microsecond-scale timings varied by up to about 2x between the two runs, so compare ratios and settled-node counts rather than single timings.
- Speed-ups are not universal. On short "local" queries at 1,000 nodes, A* and ALT were slower than Dijkstra (0.68x and 0.70x), because heuristic overhead outweighs the saved work. Both tables are in `results.md`.
- Yen's algorithm with k=5 averaged 3.7 s per query at 100,000 nodes (spur searches use plain Dijkstra), so it is not interactive on graphs that large.

## Web app

Requires Node 20+ (CI uses 22).

```bash
cd web
npm ci
npm run dev        # development server
npm run build      # typecheck + production build into web/dist
npm test           # 236 unit and component tests (vitest)
```

Browser tests need a Chrome or Chromium:

```bash
npx playwright install chromium
npx playwright test                     # normal setup
PW_CHANNEL=chrome npx playwright test    # use an installed Chrome instead
```

They cover route planning, the schedule, offline reload, a mobile viewport, and axe accessibility scans of every tab in both themes (0 violations at the time of writing). A separate test checks WCAG contrast for colour pairs across both themes.

Features: a searchable, keyboard-operable map with zoom and pan; route cards with an A/B swap and stairs preference (allow, avoid, never); closed-path marking; errands ordering; a weekly schedule with `.ics` import, conflict and insufficient-time detection, and departure times; saved places and history; optional reminders; a step-through view of Dijkstra, A* and bidirectional search; and import of your own datasets.

### Refresh the campus map

From `web/`, run the following commands. The export changes over time. Inspect any changes to connectivity, buildings and reference distances before committing a refresh.

```bash
curl -fL 'https://api.openstreetmap.org/api/0.6/map?bbox=-77.242,39.831,-77.231,39.841' -o /tmp/gettysburg.osm
node --import tsx scripts/campus.ts /tmp/gettysburg.osm
npm test
```

The script clips paths at the campus boundary and includes only footways, pedestrian ways, paths and steps. For another area, use the Data tab to import an OSM file for the current session.

## Optional local API

Docker Compose starts PostgreSQL with PostGIS and a Spring Boot service bound to loopback. Use the same database password when restarting an existing volume. Store generated credentials privately and keep them out of Git.

```bash
# From the repository root, on first setup
export DB_PASSWORD="$(openssl rand -hex 24)"
export API_PASSWORD="$(openssl rand -hex 24)"
docker compose up --build -d
# Once the API has started
curl -u "planner:$API_PASSWORD" 'http://127.0.0.1:8081/api/route?from=college-union-building&to=pennsylvania-hall'
curl -u "planner:$API_PASSWORD" 'http://127.0.0.1:8081/api/nearby?lat=39.8349268&lon=-77.2368843'
bash service/smoke.sh  # requires curl and jq
docker compose down
```

The first endpoint runs A* on the same graph as the browser. The second returns up to five destinations within 400 m, sorted by straight-line distance. Both require HTTP Basic authentication. Use this setup locally. A public deployment would need TLS, access controls and abuse protection.

## Legacy v1 app and server

```bash
java backend/CampusFlowServer.java            # http://127.0.0.1:8080
java backend/CampusFlowServer.java --test     # graph regression
npm test && npm run test:api                  # engine and HTTP tests (start the server first for test:api)
python3 -m http.server 8000 --directory docs  # static only
docker build -t campusflow . && docker run --rm -p 127.0.0.1:8080:8080 campusflow
```

The root Dockerfile packages v1. Compose builds the current API using `service/Dockerfile`.

## Java core

```bash
core/run-tests.sh                        # 17 tests
core/run-benchmark.sh                    # rewrites benchmarks/results/
python3 benchmarks/plot.py               # redraws the chart from results.json
```

## Deployment

GitHub Actions runs the Java, TypeScript, browser and API tests, checks shared fixtures and builds both Docker images. The Pages workflow publishes the web build at the site root and keeps the original app at `/v1/`. To deploy a fork, set the Pages source to GitHub Actions.

## Engineering decisions

- **Plain-JDK core instead of a framework.** It builds and tests anywhere with a JDK, which is how every Java claim here was verified. The cost is no dependency injection, ORM or web layer; those belong in a separate service.
- **Same algorithms in TypeScript and Java.** The browser needs routing offline and with no server. Java fixtures pin the two implementations to the same answers.
- **Offline-first.** Routing, schedules and storage run in the browser, so there is no account system and no server-side user data. The price is that nothing syncs between devices.
- **Provenance on every edge.** A mixed dataset can never be mistaken for a verified one.
- **Weighted-sum preferences.** Stairs "avoid" is a cost multiplier and "never" removes the edges. Simple and explainable, but it cannot find non-convex trade-offs.
- **SVG map.** The browser draws the path geometry directly from the bundled data, so the map stays usable offline without a tile service.

## Contributing

Open an issue before large changes. Keep each change small, add or update tests, and run `npx tsc --noEmit`, `npx vitest run`, `core/run-tests.sh` and the Playwright suite before pushing. Do not commit credentials, and do not label data as verified unless it was surveyed.

Further notes: [architecture](docs/ARCHITECTURE.md), [dataset provenance](docs/DATA.md), [developer guide](docs/DEVELOPMENT.md) (these describe the v1 app).

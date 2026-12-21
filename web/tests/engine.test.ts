// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildNetwork, parseCampusCsv, type Network } from '../src/engine/network';
import { avoidStairs, closeEdges, distanceCosts, edgeBetween, pathCost, walkSeconds } from '../src/engine/costs';
import { kShortest, planStops, search } from '../src/engine/search';
import { CongestionProfile, earliestArrival } from '../src/engine/congestion';
import type { Algorithm, Dataset, TraceEvent } from '../src/engine/types';

const csv = readFileSync(new URL('../../docs/data/campus.csv', import.meta.url), 'utf8');
const golden = JSON.parse(readFileSync(new URL('./fixtures/golden.json', import.meta.url), 'utf8'));
const net: Network = buildNetwork(parseCampusCsv(csv));
const ALGOS: Algorithm[] = ['dijkstra', 'astar', 'bidirectional'];
const id = (name: string) => net.index.get(name)!;

describe('campus network', () => {
  it('has the documented size and the same node order as the Java reference', () => {
    expect(net.n).toBe(24);
    expect(net.m).toBe(37);
    expect(net.ids).toEqual(golden.ids);
  });

  it('matches the Java reference on all 1,152 (pair x stairs) cases for every algorithm', () => {
    let cases = 0;
    for (const [key, cost] of [['default', distanceCosts(net)], ['avoidStairs', avoidStairs(net, distanceCosts(net))]] as const) {
      const want: (number | null)[][] = golden.distances[key];
      for (let s = 0; s < net.n; s++)
        for (let t = 0; t < net.n; t++) {
          for (const algo of ALGOS) {
            const r = search(net, s, t, cost, algo);
            if (want[s][t] === null) expect(r.found).toBe(false);
            else {
              expect(r.found).toBe(true);
              expect(r.cost).toBeCloseTo(want[s][t]!, 6);
              expect(r.nodes[0]).toBe(s);
              expect(r.nodes[r.nodes.length - 1]).toBe(t);
              expect(pathCost(net, r.nodes, cost)).toBeCloseTo(r.cost, 6);
            }
          }
          cases++;
        }
    }
    expect(cases).toBe(1152);
  });

  it('Hanson Hall to Science Center is 394 m (the original documented example)', () => {
    expect(search(net, id('hanson'), id('science'), distanceCosts(net), 'astar').cost).toBe(394);
  });

  it('A* never settles more nodes than Dijkstra by more than tie-breaking noise on this graph, and often fewer', () => {
    let fewer = 0, more = 0;
    for (let s = 0; s < net.n; s++) for (let t = 0; t < net.n; t++) {
      const d = search(net, s, t, distanceCosts(net), 'dijkstra'), a = search(net, s, t, distanceCosts(net), 'astar');
      if (a.settled < d.settled) fewer++; else if (a.settled > d.settled) more++;
    }
    expect(fewer).toBeGreaterThan(more);
  });

  it('closures and stair avoidance create detours; fully isolating a node makes it unreachable', () => {
    const base = distanceCosts(net), lib = id('library'), penn = id('penn');
    const direct = search(net, lib, penn, base, 'dijkstra').cost;
    expect(search(net, lib, penn, avoidStairs(net, base), 'dijkstra').cost).toBeGreaterThan(direct);
    expect(search(net, lib, penn, closeEdges(base, [edgeBetween(net, lib, penn, base)]), 'astar').cost).toBeGreaterThan(direct);
    const all: number[] = [];
    for (let a = net.off[lib]; a < net.off[lib + 1]; a++) all.push(net.edgeOf[a]);
    for (const algo of ALGOS) expect(search(net, lib, penn, closeEdges(base, all), algo).found).toBe(false);
  });

  it('records a replayable trace: every settled node is eventually pushed first, and the target is settled last', () => {
    const events: TraceEvent[] = [];
    const r = search(net, id('hanson'), id('science'), distanceCosts(net), 'astar', { onEvent: (e) => events.push(e) });
    const pushed = new Set<number>();
    for (const e of events) {
      if (e.kind === 'push') pushed.add(e.node);
      else expect(pushed.has(e.node)).toBe(true);
    }
    const settles = events.filter((e) => e.kind === 'settle');
    expect(settles).toHaveLength(r.settled);
    expect(settles[settles.length - 1].node).toBe(id('science'));
  });

  it('k-shortest path costs match the Java reference', () => {
    for (const row of golden.kShortest) {
      const got = kShortest(net, id(row.from), id(row.to), 5, distanceCosts(net)).map((p) => p.cost);
      expect(got).toEqual(row.costs);
    }
  });

  it('k-shortest paths are distinct, loopless, and non-decreasing', () => {
    const paths = kShortest(net, id('jaeger'), id('chapel'), 8, distanceCosts(net));
    expect(new Set(paths.map((p) => p.nodes.join(','))).size).toBe(paths.length);
    paths.forEach((p, i) => { expect(new Set(p.nodes).size).toBe(p.nodes.length); if (i) expect(p.cost).toBeGreaterThanOrEqual(paths[i - 1].cost); });
  });

  it('multi-stop planning is exact and matches the Java reference', () => {
    for (const t of golden.tours) {
      const tour = planStops(net, id(t.start), t.stops.map(id), null, distanceCosts(net));
      expect(tour.exact).toBe(true);
      expect(tour.cost).toBeCloseTo(t.openCost, 6);
      expect([...tour.order].sort()).toEqual(t.stops.map(id).sort());
    }
  });

  it('time-dependent arrivals match the Java reference, and congestion never speeds a walk up', () => {
    const secs = walkSeconds(net, 1.4, 2.0), prof = CongestionProfile.classChanges(0.5);
    for (const row of golden.timeDependent) {
      const r = earliestArrival(net, id(row.from), id(row.to), secs, prof, row.depart);
      expect(r.arriveMinute).toBeCloseTo(row.arrive, 6);
      expect(r.arriveMinute).toBeGreaterThanOrEqual(earliestArrival(net, id(row.from), id(row.to), secs, CongestionProfile.none(), row.depart).arriveMinute - 1e-9);
    }
  });

  it('rejects a profile that violates FIFO', () => {
    const bad = new CongestionProfile([0, 10, 11], [1, 4, 1]);
    expect(() => earliestArrival(net, 0, 5, walkSeconds(net, 0.2, 1), bad, 0)).toThrow(/FIFO/);
  });
});

describe('dataset validation', () => {
  const base: Dataset = {
    id: 't', title: 't', provenance: 'simulated', description: '', metric: 'planar',
    nodes: [{ id: 'a', name: 'A', category: 'academic', x: 0, y: 0 }, { id: 'b', name: 'B', category: 'academic', x: 30, y: 40 }],
    edges: [{ a: 'a', b: 'b', kind: 'walk', metres: 50, source: 'simulated' }],
  };
  it('accepts a valid dataset', () => expect(buildNetwork(base).m).toBe(1));
  it('rejects an edge shorter than the straight line (would break A* admissibility)', () => {
    expect(() => buildNetwork({ ...base, edges: [{ ...base.edges[0], metres: 49 }] })).toThrow(/shorter than the straight line/);
  });
  it('rejects duplicate nodes, unknown endpoints, self-loops and duplicate edges', () => {
    expect(() => buildNetwork({ ...base, nodes: [...base.nodes, base.nodes[0]] })).toThrow(/Duplicate node/);
    expect(() => buildNetwork({ ...base, edges: [{ ...base.edges[0], b: 'zzz' }] })).toThrow(/unknown node/);
    expect(() => buildNetwork({ ...base, edges: [{ ...base.edges[0], b: 'a' }] })).toThrow(/Self-loop/);
    expect(() => buildNetwork({ ...base, edges: [base.edges[0], { ...base.edges[0], a: 'b', b: 'a' }] })).toThrow(/Duplicate edge/);
  });
  it('validates geographic coordinates and uses haversine for the lower bound', () => {
    const geo: Dataset = { ...base, metric: 'geo', nodes: [{ id: 'a', name: 'A', category: 'academic', lat: 39.83, lon: -77.23 }, { id: 'b', name: 'B', category: 'academic', lat: 39.84, lon: -77.23 }], edges: [{ a: 'a', b: 'b', kind: 'walk', metres: 1112, source: 'osm' }] };
    const n = buildNetwork(geo);
    expect(n.lowerBound(0, 1)).toBeGreaterThan(1110);
    expect(n.lowerBound(0, 1)).toBeLessThan(1113);
    expect(() => buildNetwork({ ...geo, nodes: [{ ...geo.nodes[0], lat: 91 }, geo.nodes[1]] })).toThrow(/Invalid lat/);
  });
});

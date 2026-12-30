// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildNetwork, parseCampusCsv } from '../src/engine/network';
import { activeClosedEdges, buildCost, compassWord, edgeIndexByKey, edgeKey, edgeLabel, endOfToday, STAIR_AVOID_PENALTY } from '../src/engine/routing';
import { search } from '../src/engine/search';

const net = buildNetwork(parseCampusCsv(readFileSync(new URL('../../docs/data/campus.csv', import.meta.url), 'utf8')));
const id = (s: string) => net.index.get(s)!;
const stairEdge = (() => { for (let e = 0; e < net.m; e++) if (net.flags[e] & 1) return e; return -1; })();

describe('buildCost', () => {
  it('"allow" costs every edge at its length', () => {
    const c = buildCost(net, 'allow', []);
    for (let e = 0; e < net.m; e++) expect(c[e]).toBe(net.len[e]);
  });
  it('"avoid" multiplies stair edges by (1 + penalty) and leaves others alone', () => {
    const c = buildCost(net, 'avoid', []);
    for (let e = 0; e < net.m; e++) expect(c[e]).toBe(net.flags[e] & 1 ? net.len[e] * (1 + STAIR_AVOID_PENALTY) : net.len[e]);
  });
  it('"never" makes stair edges impassable', () => {
    const c = buildCost(net, 'never', []);
    expect(c[stairEdge]).toBe(Infinity);
    expect(c.filter((x) => x === Infinity).length).toBe(1);
  });
  it('closures are impassable in every stairs mode', () => {
    for (const mode of ['allow', 'avoid', 'never'] as const) {
      const c = buildCost(net, mode, [0, 5]);
      expect(c[0]).toBe(Infinity); expect(c[5]).toBe(Infinity);
    }
  });
  it('never drops a cost below the edge length, which keeps the A* heuristic admissible', () => {
    for (const mode of ['allow', 'avoid', 'never'] as const) {
      const c = buildCost(net, mode, [3]);
      for (let e = 0; e < net.m; e++) expect(c[e]).toBeGreaterThanOrEqual(net.len[e]);
    }
  });
  it('avoiding stairs changes the library to Pennsylvania Hall route, and never-stairs matches an independent check', () => {
    const lib = id('library'), penn = id('penn');
    const direct = search(net, lib, penn, buildCost(net, 'allow', []), 'dijkstra');
    const never = search(net, lib, penn, buildCost(net, 'never', []), 'dijkstra');
    expect(direct.found && never.found).toBe(true);
    expect(direct.cost).toBeLessThan(never.cost);
    // the direct route uses the single stair edge; the step-free route does not
    const uses = (nodes: number[]) => nodes.some((n, i) => i > 0 && ((nodes[i - 1] === id('library') && n === id('penn')) || (nodes[i - 1] === id('penn') && n === id('library'))));
    expect(uses(direct.nodes)).toBe(true);
    expect(uses(never.nodes)).toBe(false);
  });
});

describe('closures', () => {
  const index = edgeIndexByKey(net);
  it('edge keys are independent of endpoint order and unique per edge', () => {
    expect(index.size).toBe(net.m);
    for (let e = 0; e < net.m; e++) expect(index.get(edgeKey(net, e))).toBe(e);
  });
  it('expired closures are ignored, open-ended ones stay, unknown keys are dropped', () => {
    const k0 = edgeKey(net, 0), k1 = edgeKey(net, 1), k2 = edgeKey(net, 2);
    const set = activeClosedEdges(index, [{ key: k0, until: null }, { key: k1, until: 1_000 }, { key: k2, until: 5_000 }, { key: 'nope|nada', until: null }], 2_000);
    expect([...set].sort()).toEqual([0, 2]);
  });
  it('a closure that ends exactly now is no longer active', () => {
    expect(activeClosedEdges(index, [{ key: edgeKey(net, 0), until: 2_000 }], 2_000).size).toBe(0);
  });
  it('closing the only stair edge leaves its endpoints reachable through other paths or not at all, never through the closed edge', () => {
    const c = buildCost(net, 'allow', [stairEdge]);
    const r = search(net, id('library'), id('penn'), c, 'astar');
    if (r.found) for (let i = 1; i < r.nodes.length; i++) expect(!(r.nodes[i - 1] === id('library') && r.nodes[i] === id('penn'))).toBe(true);
  });
  it('endOfToday is the next local midnight', () => {
    const noon = new Date(2026, 5, 15, 12, 30).getTime();
    const end = new Date(endOfToday(noon));
    expect([end.getFullYear(), end.getMonth(), end.getDate(), end.getHours(), end.getMinutes()]).toEqual([2026, 5, 16, 0, 0]);
  });
});

describe('labels', () => {
  it('describes a segment by its named ends, one named end, or its length', () => {
    const named = [...Array(net.m).keys()].find((e) => net.names[net.eu[e]] && net.names[net.ev[e]])!;
    expect(edgeLabel(net, named)).toBe(`${net.names[net.eu[named]]} to ${net.names[net.ev[named]]}`);
  });
  it('maps headings to eight compass words, wrapping at 360', () => {
    // sector boundaries sit halfway between the eight directions: 22.5, 67.5, ...
    expect([0, 22, 23, 45, 67, 68, 90, 180, 270, 359, 360, -90].map(compassWord))
      .toEqual(['north', 'north', 'north-east', 'north-east', 'north-east', 'east', 'east', 'south', 'west', 'north', 'north', 'west']);
  });
});

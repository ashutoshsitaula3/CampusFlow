import { it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildNetwork } from '../src/engine/network';
import { biggestDetour, compareWalks, reachableLines } from '../src/engine/reach';
import { distanceCosts, closeEdges } from '../src/engine/costs';
import { distancesFrom } from '../src/engine/search';

const net = buildNetwork(JSON.parse(readFileSync('public/datasets/gettysburg-osm.json', 'utf8')));
const start = net.index.get('college-union-building')!;
const base = distanceCosts(net);

it('matches exhaustive removal of every eligible path without disconnecting buildings', () => {
  const { places, before } = compareWalks(net, start, base, new Set());
  const score = (e: number) => {
    const d = distancesFrom(net, start, closeEdges(base, [e]));
    return places.every(i => Number.isFinite(d[i])) ? places.reduce((n,i) => n + d[i] - before[i], 0) : -1;
  };
  const candidate = biggestDetour(net, start, base)!;
  expect(score(candidate)).toBeCloseTo(Math.max(...Array.from(base, (_,e) => net.source[e] === 'derived' ? -1 : score(e))), 6);
  const { after } = compareWalks(net, start, base, new Set([candidate]));
  expect(places.filter(i => before[i] <= 400)).toHaveLength(11);
  expect(places.filter(i => after[i] <= 400)).toHaveLength(10);
  expect(base[candidate]).toBe(net.len[candidate]);
});

it('distinguishes disconnection from a finite delay', () => {
  const { after, places } = compareWalks(net, start, base, new Set(net.edgeOf));
  expect(places.every(i => after[i] === Infinity)).toBe(true);
  expect(after[start]).toBe(0);
});

it('keeps gaps between reachable ends and follows bends', () => {
  const tiny = { ...net, m: 1, eu: Int32Array.of(0), ev: Int32Array.of(1), edgeShape: [Float64Array.of(0,0,3,0,3,7)] };
  const lines = (budget: number, cost = 10) => reachableLines(tiny, Float64Array.of(0, 0), Float64Array.of(cost), budget);
  expect(lines(4)).toBe('M0 0L3 0L3 1M3 7L3 3');
  expect(lines(5)).toBe('M0 0L3 0L3 7');
  expect(lines(5, Infinity)).toBe('');
  expect(lines(0)).toBe('');
});

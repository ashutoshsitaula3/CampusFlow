import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildNetwork } from '../src/engine/network';
import { buildCost } from '../src/engine/routing';
import { search } from '../src/engine/search';

describe('published pedestrian map', () => {
  const net = buildNetwork(JSON.parse(readFileSync('public/datasets/gettysburg-osm.json', 'utf8')));
  const costs = buildCost(net, 'allow', []);
  const places = net.ids.map((_, i) => i).filter(i => net.categories[i] !== 'junction');

  it('retains the provenance of all 18 building connections', () => {
    expect(places).toHaveLength(18);
    expect(net.dataset.edges.filter(e => e.source === 'derived')).toHaveLength(18);
    expect(net.dataset.edges.every(e => ['osm', 'derived'].includes(e.source))).toBe(true);
  });

  it('agrees on route length across all ordered pairs of buildings', () => {
    for (const s of places) for (const t of places) {
      const d = search(net, s, t, costs, 'dijkstra');
      expect(d.found).toBe(true);
      for (const mode of ['astar', 'bidirectional'] as const) {
        expect(search(net, s, t, costs, mode).cost).toBeCloseTo(d.cost, 6);
      }
    }
    const result = search(net, net.index.get('college-union-building')!, net.index.get('pennsylvania-hall')!, costs, 'astar');
    expect(result.cost).toBeCloseTo(343.61, 3);
  });
});

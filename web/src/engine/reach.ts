import type { Network } from './network';
import { closeEdges, type CostVector } from './costs';
import { distancesFrom } from './search';

export function compareWalks(net: Network, origin: number, base: CostVector, blocked: Set<number>) {
  const before = distancesFrom(net, origin, base);
  const costs = closeEdges(base, blocked);
  const after = blocked.size ? distancesFrom(net, origin, costs) : before;
  const places = net.ids.map((_, i) => i).filter(i => i !== origin && net.categories[i] !== 'junction')
    .sort((a, b) => after[a] - after[b] || net.names[a].localeCompare(net.names[b]));
  return { before, after, costs, places };
}

// Removing a non-tight edge cannot change any shortest distance from this origin.
// Evaluate each candidate independently. Exclude isolated destinations from detour totals.
export function biggestDetour(net: Network, origin: number, base: CostVector) {
  if (net.m > 800 || net.n > 800) return null;
  const { before, places } = compareWalks(net, origin, base, new Set());
  let best: number | null = null, score = 0;
  for (let e = 0; e < net.m; e++) {
    const a = before[net.eu[e]], b = before[net.ev[e]];
    if (net.source[e] === 'derived' || !Number.isFinite(a + b + base[e]) ||
        Math.abs(Math.abs(a - b) - base[e]) > 1e-6) continue;
    const d = distancesFrom(net, origin, closeEdges(base, [e]));
    if (places.some(i => Number.isFinite(before[i]) && !Number.isFinite(d[i]))) continue;
    const delay = places.reduce((sum, i) => sum + (Number.isFinite(d[i]) ? d[i] - before[i] : 0), 0);
    if (delay > score + 1e-6) { best = e; score = delay; }
  }
  return best;
}

// Trace the reachable portion from each end. An edge can contain an unreachable gap
// even when BOTH endpoints are inside the budget. Preserve bends in the path geometry.
export function reachableLines(net: Network, dist: Float64Array, costs: CostVector, budget: number) {
  const paths: string[] = [];
  for (let e = 0; e < net.m; e++) {
    if (!Number.isFinite(costs[e])) continue;
    const left = Math.max(0, (budget - dist[net.eu[e]]) / costs[e]);
    const right = Math.max(0, (budget - dist[net.ev[e]]) / costs[e]);
    if (!left && !right) continue;
    const pts = net.edgeShape[e];
    let length = 0;
    const segment = (i: number, j: number) => Math.hypot(pts[i] - pts[j], pts[i+1] - pts[j+1]);
    for (let i = 2; i < pts.length; i += 2) length += segment(i-2, i);
    function draw(start: number, step: number, fraction: number) {
      if (fraction <= 0) return;
      let remaining = length * fraction;
      paths.push('M' + pts[start] + ' ' + pts[start+1]);
      for (let i = start + step; i >= 0 && i < pts.length && remaining > 0; i += step) {
        const j = i - step, len = segment(i, j);
        if (!len) continue;
        const t = Math.min(remaining / len, 1);
        paths.push('L' + (pts[j] + t * (pts[i] - pts[j])) + ' ' + (pts[j+1] + t * (pts[i+1] - pts[j+1])));
        remaining -= len;
      }
    }
    if (left + right >= 1) draw(0, 2, 1);
    else { draw(0, 2, left); draw(pts.length - 2, -2, right); }
  }
  return paths.join('');
}

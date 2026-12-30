import { STAIRS, type Network } from './network';

export type CostVector = Float64Array;

export const distanceCosts = (net: Network): CostVector => Float64Array.from(net.len);

export function closeEdges(base: CostVector, edges: Iterable<number>): CostVector {
  const c = Float64Array.from(base);
  for (const e of edges) c[e] = Infinity;
  return c;
}

export function avoidStairs(net: Network, base: CostVector): CostVector {
  const c = Float64Array.from(base);
  for (let e = 0; e < net.m; e++) if (net.flags[e] & STAIRS) c[e] = Infinity;
  return c;
}

/** Walking time in seconds. Stairs are slower by `stairsFactor`. */
export function walkSeconds(net: Network, metresPerSecond: number, stairsFactor = 2): CostVector {
  if (!(metresPerSecond > 0)) throw new Error('Walking speed must be positive');
  const c = new Float64Array(net.m);
  for (let e = 0; e < net.m; e++) c[e] = (net.len[e] / metresPerSecond) * (net.flags[e] & STAIRS ? stairsFactor : 1);
  return c;
}

/** Largest f with cost[e] >= f * len[e] over open edges: makes f * straightLine an admissible A* heuristic. */
export function lowerBoundFactor(net: Network, cost: CostVector): number {
  let f = Infinity;
  for (let e = 0; e < net.m; e++) if (cost[e] !== Infinity) f = Math.min(f, cost[e] / net.len[e]);
  return Number.isFinite(f) ? f : 0;
}

export function edgeBetween(net: Network, u: number, v: number, cost: CostVector): number {
  let best = -1;
  for (let a = net.off[u]; a < net.off[u + 1]; a++) {
    const e = net.edgeOf[a];
    if (net.head[a] === v && cost[e] !== Infinity && (best < 0 || cost[e] < cost[best])) best = e;
  }
  return best;
}

export function pathCost(net: Network, nodes: number[], cost: CostVector): number {
  let sum = 0;
  for (let i = 1; i < nodes.length; i++) {
    const e = edgeBetween(net, nodes[i - 1], nodes[i], cost);
    if (e < 0) return Infinity;
    sum += cost[e];
  }
  return sum;
}

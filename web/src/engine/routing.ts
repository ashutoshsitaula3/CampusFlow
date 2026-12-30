import { distanceCosts, type CostVector } from './costs';
import { STAIRS, type Network } from './network';

/** How strongly routes avoid stairs. */
export type StairsMode = 'allow' | 'avoid' | 'never';

/**
 * "Avoid" is a weighted-sum scalarisation of distance and stair burden: each stair metre costs (1 + penalty) metres,
 * so stairs are used only if the alternative is more than (1 + penalty) times longer over that stretch.
 * Costs never drop below length, so the straight-line A* heuristic stays admissible.
 */
export const STAIR_AVOID_PENALTY = 3;

export function buildCost(net: Network, stairs: StairsMode, closedEdges: Iterable<number>): CostVector {
  const c = distanceCosts(net);
  if (stairs !== 'allow') {
    for (let e = 0; e < net.m; e++) if (net.flags[e] & STAIRS) c[e] = stairs === 'never' ? Infinity : net.len[e] * (1 + STAIR_AVOID_PENALTY);
  }
  for (const e of closedEdges) c[e] = Infinity;
  return c;
}

/** Stable identifier of an edge from its endpoint ids, independent of edge order. */
export function edgeKey(net: Network, e: number): string {
  const a = net.ids[net.eu[e]], b = net.ids[net.ev[e]];
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

export function edgeIndexByKey(net: Network): Map<string, number> {
  const m = new Map<string, number>();
  for (let e = 0; e < net.m; e++) m.set(edgeKey(net, e), e);
  return m;
}

/** Edges currently closed: closures that exist in this dataset and have not expired. */
export function activeClosedEdges(index: Map<string, number>, closures: { key: string; until: number | null }[], now: number): Set<number> {
  const out = new Set<number>();
  for (const c of closures) {
    if (c.until !== null && c.until <= now) continue;
    const e = index.get(c.key);
    if (e !== undefined) out.add(e);
  }
  return out;
}

/** End of the local day as epoch ms (closures "for today" expire at midnight). */
export function endOfToday(now: number): number {
  const d = new Date(now);
  d.setHours(24, 0, 0, 0);
  return d.getTime();
}

/** Human label for a path segment: "Library Walk and Science Walk" or "Path of 62 m" when its ends are unnamed. */
export function edgeLabel(net: Network, e: number): string {
  const a = net.names[net.eu[e]], b = net.names[net.ev[e]];
  if (a && b) return `${a} to ${b}`;
  if (a || b) return `Path near ${a || b}`;
  return `Path segment of ${Math.round(net.len[e])} m`;
}

export const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'] as const;
export const compassWord = (deg: number): string => COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

import { MinHeap } from './heap';
import { edgeBetween, lowerBoundFactor, pathCost, type CostVector } from './costs';
import type { Network } from './network';
import type { Algorithm, SearchResult, TraceEvent } from './types';

export interface SearchOptions {
  /** Called for every frontier insertion and every settled node (used by the algorithm visualiser). */
  onEvent?: (e: TraceEvent) => void;
  bannedNodes?: Set<number>;
  bannedEdges?: Set<number>;
}

const none = (settled: number, relaxed: number): SearchResult => ({ found: false, nodes: [], cost: Infinity, settled, relaxed });

/** Shortest path on an undirected network. All three algorithms return the same cost; they differ in work done. */
export function search(net: Network, s: number, t: number, cost: CostVector, algorithm: Algorithm, opts: SearchOptions = {}): SearchResult {
  if (s < 0 || t < 0 || s >= net.n || t >= net.n) throw new Error('Unknown location');
  if (algorithm === 'bidirectional') return bidirectional(net, s, t, cost, opts);
  return unidirectional(net, s, t, cost, algorithm === 'astar', opts);
}

function unidirectional(net: Network, s: number, t: number, cost: CostVector, useHeuristic: boolean, opts: SearchOptions): SearchResult {
  const factor = useHeuristic ? lowerBoundFactor(net, cost) : 0;
  const h = (v: number) => (useHeuristic ? factor * net.lowerBound(v, t) : 0);
  const dist = new Float64Array(net.n).fill(Infinity), parent = new Int32Array(net.n).fill(-1), done = new Uint8Array(net.n);
  const heap = new MinHeap();
  dist[s] = 0; heap.push(h(s), s); opts.onEvent?.({ kind: 'push', node: s, cost: 0, side: 'f' });
  let settled = 0, relaxed = 0;
  while (heap.size) {
    const u = heap.pop();
    if (done[u]) continue;
    done[u] = 1; settled++;
    opts.onEvent?.({ kind: 'settle', node: u, cost: dist[u], side: 'f' });
    if (u === t) break;
    for (let a = net.off[u]; a < net.off[u + 1]; a++) {
      const e = net.edgeOf[a], c = cost[e];
      if (c === Infinity || opts.bannedEdges?.has(e)) continue;
      const v = net.head[a];
      if (opts.bannedNodes?.has(v)) continue;
      const nd = dist[u] + c; relaxed++;
      if (nd < dist[v]) {
        dist[v] = nd; parent[v] = u; heap.push(nd + h(v), v);
        opts.onEvent?.({ kind: 'push', node: v, cost: nd, side: 'f' });
      }
    }
  }
  if (!done[t]) return none(settled, relaxed);
  const nodes: number[] = [];
  for (let x = t; x !== -1; x = parent[x]) nodes.push(x);
  nodes.reverse();
  return { found: true, nodes, cost: dist[t], settled, relaxed };
}

function bidirectional(net: Network, s: number, t: number, cost: CostVector, opts: SearchOptions): SearchResult {
  if (s === t) return { found: true, nodes: [s], cost: 0, settled: 1, relaxed: 0 };
  const dist = [new Float64Array(net.n).fill(Infinity), new Float64Array(net.n).fill(Infinity)];
  const parent = [new Int32Array(net.n).fill(-1), new Int32Array(net.n).fill(-1)];
  const done = [new Uint8Array(net.n), new Uint8Array(net.n)];
  const heaps = [new MinHeap(), new MinHeap()];
  dist[0][s] = 0; dist[1][t] = 0; heaps[0].push(0, s); heaps[1].push(0, t);
  opts.onEvent?.({ kind: 'push', node: s, cost: 0, side: 'f' }); opts.onEvent?.({ kind: 'push', node: t, cost: 0, side: 'b' });
  let mu = Infinity, meet = -1, settled = 0, relaxed = 0;
  const top = (i: number) => { const h = heaps[i]; while (h.size && done[i][h.peekValue()]) h.pop(); return h.size ? h.peekKey() : Infinity; };
  for (;;) {
    const tf = top(0), tb = top(1);
    if (tf === Infinity || tb === Infinity || tf + tb >= mu) break;
    const side = tf <= tb ? 0 : 1, other = 1 - side;
    const u = heaps[side].pop();
    if (done[side][u]) continue;
    done[side][u] = 1; settled++;
    opts.onEvent?.({ kind: 'settle', node: u, cost: dist[side][u], side: side === 0 ? 'f' : 'b' });
    for (let a = net.off[u]; a < net.off[u + 1]; a++) {
      const c = cost[net.edgeOf[a]];
      if (c === Infinity) continue;
      const v = net.head[a], nd = dist[side][u] + c; relaxed++;
      if (nd < dist[side][v]) {
        dist[side][v] = nd; parent[side][v] = u; heaps[side].push(nd, v);
        opts.onEvent?.({ kind: 'push', node: v, cost: nd, side: side === 0 ? 'f' : 'b' });
        if (dist[other][v] !== Infinity && nd + dist[other][v] < mu) { mu = nd + dist[other][v]; meet = v; }
      }
    }
  }
  if (meet < 0) return none(settled, relaxed);
  const nodes: number[] = [];
  for (let x = meet; x !== -1; x = parent[0][x]) nodes.push(x);
  nodes.reverse();
  for (let x = parent[1][meet]; x !== -1; x = parent[1][x]) nodes.push(x);
  return { found: true, nodes, cost: mu, settled, relaxed };
}

/** Yen's algorithm: k cheapest loopless paths (node sequences), non-decreasing cost. */
export function kShortest(net: Network, s: number, t: number, k: number, cost: CostVector): SearchResult[] {
  const first = search(net, s, t, cost, 'dijkstra');
  if (!first.found) return [];
  const accepted: SearchResult[] = [first];
  const candidates: SearchResult[] = [];
  const seen = new Set<string>([first.nodes.join(',')]);
  while (accepted.length < k) {
    const prev = accepted[accepted.length - 1].nodes;
    for (let i = 0; i < prev.length - 1; i++) {
      const bannedEdges = new Set<number>(), bannedNodes = new Set<number>();
      for (const p of accepted) {
        if (p.nodes.length > i + 1 && prefixEqual(p.nodes, prev, i)) {
          const e = edgeBetween(net, p.nodes[i], p.nodes[i + 1], cost);
          if (e >= 0) bannedEdges.add(e);
        }
      }
      for (let j = 0; j < i; j++) bannedNodes.add(prev[j]);
      const spur = search(net, prev[i], t, cost, 'dijkstra', { bannedEdges, bannedNodes });
      if (!spur.found) continue;
      const total = [...prev.slice(0, i), ...spur.nodes];
      const key = total.join(',');
      if (!seen.has(key)) { seen.add(key); candidates.push({ found: true, nodes: total, cost: pathCost(net, total, cost), settled: 0, relaxed: 0 }); }
    }
    if (!candidates.length) break;
    candidates.sort((x, y) => x.cost - y.cost);
    accepted.push(candidates.shift()!);
  }
  return accepted;
}

function prefixEqual(a: number[], b: number[], upToInclusive: number): boolean {
  for (let i = 0; i <= upToInclusive; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** Single-source distances (Infinity = unreachable). */
export function distancesFrom(net: Network, s: number, cost: CostVector): Float64Array {
  const dist = new Float64Array(net.n).fill(Infinity), done = new Uint8Array(net.n), heap = new MinHeap();
  dist[s] = 0; heap.push(0, s);
  while (heap.size) {
    const u = heap.pop();
    if (done[u]) continue;
    done[u] = 1;
    for (let a = net.off[u]; a < net.off[u + 1]; a++) {
      const c = cost[net.edgeOf[a]];
      if (c === Infinity) continue;
      const v = net.head[a], nd = dist[u] + c;
      if (nd < dist[v]) { dist[v] = nd; heap.push(nd, v); }
    }
  }
  return dist;
}

export interface Tour { found: boolean; order: number[]; cost: number; exact: boolean }
export const EXACT_STOP_LIMIT = 12;

/** Cheapest order to visit all stops from `start` (optionally ending at `end`). Exact via Held-Karp up to 12 stops, else 2-opt. */
export function planStops(net: Network, start: number, stops: number[], end: number | null, cost: CostVector): Tour {
  const k = stops.length;
  const pts = [start, ...stops, ...(end === null ? [] : [end])];
  const d = pts.map((p) => { const all = distancesFrom(net, p, cost); return pts.map((q) => all[q]); });
  if (k === 0) return { found: end === null || Number.isFinite(d[0][1]), order: [], cost: end === null ? 0 : d[0][1], exact: true };
  const hasEnd = end !== null, last = pts.length - 1;
  const tourCost = (idx: number[]) => { let c = 0, p = 0; for (const s of idx) { c += d[p][s]; p = s; } return hasEnd ? c + d[p][last] : c; };
  let idx: number[];
  const exact = k <= EXACT_STOP_LIMIT;
  if (exact) {
    const full = (1 << k) - 1;
    const dp = Array.from({ length: 1 << k }, () => new Float64Array(k).fill(Infinity));
    const from = Array.from({ length: 1 << k }, () => new Int8Array(k));
    for (let j = 0; j < k; j++) dp[1 << j][j] = d[0][j + 1];
    for (let mask = 1; mask <= full; mask++)
      for (let j = 0; j < k; j++) {
        if (!(mask & (1 << j)) || dp[mask][j] === Infinity) continue;
        for (let nx = 0; nx < k; nx++) {
          if (mask & (1 << nx)) continue;
          const nm = mask | (1 << nx), c = dp[mask][j] + d[j + 1][nx + 1];
          if (c < dp[nm][nx]) { dp[nm][nx] = c; from[nm][nx] = j; }
        }
      }
    let bestJ = 0, best = Infinity;
    for (let j = 0; j < k; j++) { const c = dp[full][j] + (hasEnd ? d[j + 1][last] : 0); if (c < best) { best = c; bestJ = j; } }
    idx = new Array<number>(k);
    let mask = full, j = bestJ;
    for (let i = k - 1; i >= 0; i--) { idx[i] = j + 1; const pj = from[mask][j]; mask &= ~(1 << j); j = pj; }
  } else {
    const used = new Set<number>(); idx = []; let cur = 0;
    for (let i = 0; i < k; i++) { let b = -1; for (let s = 1; s <= k; s++) if (!used.has(s) && (b < 0 || d[cur][s] < d[cur][b])) b = s; idx.push(b); used.add(b); cur = b; }
    for (let improved = true; improved;) {
      improved = false;
      for (let i = 0; i < k - 1; i++) for (let j = i + 1; j < k; j++) {
        const before = tourCost(idx);
        idx = [...idx.slice(0, i), ...idx.slice(i, j + 1).reverse(), ...idx.slice(j + 1)];
        if (tourCost(idx) < before - 1e-9) improved = true;
        else idx = [...idx.slice(0, i), ...idx.slice(i, j + 1).reverse(), ...idx.slice(j + 1)];
      }
    }
  }
  const total = tourCost(idx);
  if (!Number.isFinite(total)) return { found: false, order: [], cost: Infinity, exact };
  return { found: true, order: idx.map((i) => stops[i - 1]), cost: total, exact };
}

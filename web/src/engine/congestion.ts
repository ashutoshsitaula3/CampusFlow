import type { Network } from './network';
import type { CostVector } from './costs';
import { MinHeap } from './heap';

/**
 * Piecewise-linear walking-time multiplier m(t) >= 1 over minutes of the day.
 * This is a MODEL of class-change crowding, not measured data. See core/CongestionProfile.java.
 */
export class CongestionProfile {
  constructor(private readonly t: number[], private readonly m: number[]) {
    if (t.length !== m.length || t.length < 1) throw new Error('Invalid congestion profile');
    m.forEach((x, i) => { if (!(x >= 1)) throw new Error('Multiplier must be >= 1'); if (i && !(t[i] > t[i - 1])) throw new Error('Minutes must increase'); });
  }
  static none(): CongestionProfile { return new CongestionProfile([0], [1]); }
  /** Bumps of height `amplitude` around each hh:55 class change between 09:00 and 17:00 (up 5 min, down 10 min). */
  static classChanges(amplitude: number): CongestionProfile {
    const ts = [0], ms = [1];
    for (let i = 0; i < 9; i++) { const b = (8 + i) * 60 + 50; ts.push(b, b + 5, b + 15); ms.push(1, 1 + amplitude, 1); }
    ts.push(1440); ms.push(1);
    return new CongestionProfile(ts, ms);
  }
  at(minute: number): number {
    const { t, m } = this;
    if (minute <= t[0]) return m[0];
    if (minute >= t[t.length - 1]) return m[m.length - 1];
    let lo = 0, hi = t.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (t[mid] <= minute) lo = mid; else hi = mid; }
    return m[lo] + ((m[hi] - m[lo]) * (minute - t[lo])) / (t[hi] - t[lo]);
  }
  minSlope(): number {
    let s = 0;
    for (let i = 1; i < this.t.length; i++) s = Math.min(s, (this.m[i] - this.m[i - 1]) / (this.t[i] - this.t[i - 1]));
    return s;
  }
  requireFifo(maxEdgeMinutes: number): void {
    if (maxEdgeMinutes * -this.minSlope() >= 1) throw new Error('Congestion profile violates the FIFO property');
  }
}

export interface TimedRoute { found: boolean; nodes: number[]; departMinute: number; arriveMinute: number }

/** Earliest arrival when traversal time depends on departure time. `secs` is the free-flow walking time per edge. */
export function earliestArrival(net: Network, s: number, t: number, secs: CostVector, profile: CongestionProfile, departMinute: number): TimedRoute {
  let maxMin = 0;
  for (let e = 0; e < net.m; e++) if (secs[e] !== Infinity) maxMin = Math.max(maxMin, secs[e] / 60);
  profile.requireFifo(maxMin);
  const arr = new Float64Array(net.n).fill(Infinity), parent = new Int32Array(net.n).fill(-1), done = new Uint8Array(net.n), heap = new MinHeap();
  arr[s] = departMinute; heap.push(departMinute, s);
  while (heap.size) {
    const u = heap.pop();
    if (done[u]) continue;
    done[u] = 1;
    if (u === t) break;
    for (let a = net.off[u]; a < net.off[u + 1]; a++) {
      const c = secs[net.edgeOf[a]];
      if (c === Infinity) continue;
      const v = net.head[a], na = arr[u] + (c / 60) * profile.at(arr[u]);
      if (na < arr[v]) { arr[v] = na; parent[v] = u; heap.push(na, v); }
    }
  }
  if (arr[t] === Infinity) return { found: false, nodes: [], departMinute, arriveMinute: Infinity };
  const nodes: number[] = [];
  for (let x = t; x !== -1; x = parent[x]) nodes.push(x);
  return { found: true, nodes: nodes.reverse(), departMinute, arriveMinute: arr[t] };
}

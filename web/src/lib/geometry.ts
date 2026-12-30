import type { Network } from '../engine/network';
import { pointSegment } from './viewport';

/** Cheapest edge between two nodes by length (ignores closures), or -1. */
export function edgeAny(net: Network, u: number, v: number): number {
  let best = -1;
  for (let a = net.off[u]; a < net.off[u + 1]; a++) if (net.head[a] === v && (best < 0 || net.len[net.edgeOf[a]] < net.len[best])) best = net.edgeOf[a];
  return best;
}

/** World-space polyline (flat x,y pairs) of a node path, following each edge's drawing geometry. */
export function pathPoints(net: Network, nodes: number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < nodes.length; i++) {
    const e = edgeAny(net, nodes[i - 1], nodes[i]);
    if (e < 0) continue;
    const shape = net.edgeShape[e];
    const forward = net.eu[e] === nodes[i - 1];
    const n = shape.length / 2;
    for (let k = 0; k < n; k++) {
      const j = forward ? k : n - 1 - k;
      if (i > 1 && k === 0) continue; // skip the repeated joint
      out.push(shape[2 * j], shape[2 * j + 1]);
    }
  }
  if (!out.length && nodes.length === 1) out.push(net.px[nodes[0]], net.py[nodes[0]]);
  return out;
}

/** Nearest edge to a world point within `maxMetres`, or -1. Linear scan: used for clicks and hovers only. */
export function nearestEdge(net: Network, x: number, y: number, maxMetres: number): number {
  let best = -1, bestD = maxMetres;
  for (let e = 0; e < net.m; e++) {
    const s = net.edgeShape[e];
    for (let k = 0; k + 3 < s.length; k += 2) {
      const d = pointSegment(x, y, s[k], s[k + 1], s[k + 2], s[k + 3]);
      if (d < bestD) { bestD = d; best = e; }
    }
  }
  return best;
}

export interface RouteStats {
  metres: number;
  stairsMetres: number;
  stairSegments: number;
  /** Metres of the route by data source. */
  bySource: Record<string, number>;
  /** Fraction of the route's length that comes from surveyed data. */
  verifiedFraction: number;
}

export function routeStats(net: Network, nodes: number[]): RouteStats {
  const bySource: Record<string, number> = {};
  let metres = 0, stairsMetres = 0, stairSegments = 0;
  for (let i = 1; i < nodes.length; i++) {
    const e = edgeAny(net, nodes[i - 1], nodes[i]);
    if (e < 0) continue;
    metres += net.len[e];
    bySource[net.source[e]] = (bySource[net.source[e]] ?? 0) + net.len[e];
    if (net.flags[e] & 1) { stairsMetres += net.len[e]; stairSegments++; }
  }
  return { metres, stairsMetres, stairSegments, bySource, verifiedFraction: metres > 0 ? (bySource.surveyed ?? 0) / metres : 0 };
}

/** Nearest named destination within `maxMetres` of a geographic position, for optional GPS. Planar datasets return null. */
export function nearestBuilding(net: Network, lat: number, lon: number, maxMetres: number): { node: number; metres: number } | null {
  if (net.dataset.metric !== 'geo') return null;
  let best = -1, bestD = maxMetres;
  for (let i = 0; i < net.n; i++) {
    if (net.categories[i] === 'junction') continue;
    const nd = net.dataset.nodes[i];
    const d = haversineMetres(lat, lon, nd.lat!, nd.lon!);
    if (d <= bestD) { bestD = d; best = i; }
  }
  return best < 0 ? null : { node: best, metres: bestD };
}

function haversineMetres(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6_371_008.8, r = Math.PI / 180;
  const s1 = Math.sin(((lat2 - lat1) * r) / 2), s2 = Math.sin(((lon2 - lon1) * r) / 2);
  return 2 * R * Math.asin(Math.sqrt(s1 * s1 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * s2 * s2));
}

/** Estimated walking time in seconds along a node path; stairs take `stairsFactor` times longer. */
export function pathSeconds(net: Network, nodes: number[], metresPerSecond: number, stairsFactor = 2): number {
  let t = 0;
  for (let i = 1; i < nodes.length; i++) {
    const e = edgeAny(net, nodes[i - 1], nodes[i]);
    if (e < 0) continue;
    t += (net.len[e] / metresPerSecond) * (net.flags[e] & 1 ? stairsFactor : 1);
  }
  return t;
}

/** Compass-style heading in degrees clockwise from "up" (north) for a world-space direction (x east, y north). */
export function headingDegrees(dx: number, dy: number): number {
  return ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
}

/** Heading of the first leg of a route, or 0 for an empty or zero-length route. */
export function initialHeading(net: Network, nodes: number[]): number {
  const pts = pathPoints(net, nodes);
  for (let i = 2; i + 1 < pts.length; i += 2) {
    const dx = pts[i] - pts[0], dy = pts[i + 1] - pts[1];
    if (Math.hypot(dx, dy) > 0.5) return headingDegrees(dx, dy);
  }
  return 0;
}

import type { Dataset, DatasetEdge, DatasetNode, Category, EdgeSource } from './types';

export const STAIRS = 1;
export const EARTH_RADIUS_M = 6_371_008.8;

export interface Network {
  dataset: Dataset;
  n: number;
  m: number;
  ids: string[];
  names: string[];
  categories: Category[];
  index: Map<string, number>;
  /** Projected coordinates in metres (x east, y north) used for drawing. */
  px: Float64Array;
  py: Float64Array;
  off: Int32Array;
  head: Int32Array;
  edgeOf: Int32Array;
  eu: Int32Array;
  ev: Int32Array;
  len: Float64Array;
  flags: Uint8Array;
  /** 1 only for edges whose source is 'surveyed'. */
  verified: Uint8Array;
  source: EdgeSource[];
  /** Drawing geometry per edge as flat [x0,y0,x1,y1,...] in projected metres, oriented from eu[e] to ev[e]. */
  edgeShape: Float64Array[];
  /** Maps geographic degrees to the projected drawing plane (identity-like for planar datasets). */
  project(lat: number, lon: number): [number, number];
  /** Straight-line lower bound (metres) between two nodes. */
  lowerBound(u: number, v: number): number;
}

export function haversine(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const p1 = (lat1 * Math.PI) / 180, p2 = (lat2 * Math.PI) / 180;
  const s1 = Math.sin((p2 - p1) / 2), s2 = Math.sin((((lon2 - lon1) * Math.PI) / 180) / 2);
  const h = s1 * s1 + Math.cos(p1) * Math.cos(p2) * s2 * s2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Validates a dataset and compiles it into flat typed arrays. Throws with a precise message on invalid data. */
export function buildNetwork(ds: Dataset): Network {
  const n = ds.nodes.length;
  if (n === 0) throw new Error('Dataset has no nodes');
  const index = new Map<string, number>();
  ds.nodes.forEach((node, i) => {
    if (index.has(node.id)) throw new Error(`Duplicate node id: ${node.id}`);
    index.set(node.id, i);
  });
  const geo = ds.metric === 'geo';
  const px = new Float64Array(n), py = new Float64Array(n);
  const lat = new Float64Array(n), lon = new Float64Array(n);
  let project: (la: number, lo: number) => [number, number] = (la, lo) => [lo, la];
  if (geo) {
    let lat0 = 0, lon0 = 0;
    for (const node of ds.nodes) { assertGeo(node); lat0 += node.lat!; lon0 += node.lon!; }
    lat0 /= n; lon0 /= n;
    const k = Math.cos((lat0 * Math.PI) / 180);
    project = (la, lo) => [((lo - lon0) * Math.PI / 180) * EARTH_RADIUS_M * k, ((la - lat0) * Math.PI / 180) * EARTH_RADIUS_M];
    ds.nodes.forEach((node, i) => {
      lat[i] = node.lat!; lon[i] = node.lon!;
      [px[i], py[i]] = project(node.lat!, node.lon!);
    });
  } else {
    ds.nodes.forEach((node, i) => {
      if (!Number.isFinite(node.x) || !Number.isFinite(node.y)) throw new Error(`Invalid coordinates for ${node.id}`);
      px[i] = node.x!; py[i] = node.y!;
    });
  }
  const lowerBound = geo
    ? (u: number, v: number) => haversine(lat[u], lon[u], lat[v], lon[v])
    : (u: number, v: number) => Math.hypot(px[u] - px[v], py[u] - py[v]);

  const m = ds.edges.length;
  const edgeShape: Float64Array[] = new Array(m);
  const eu = new Int32Array(m), ev = new Int32Array(m), len = new Float64Array(m), flags = new Uint8Array(m), verified = new Uint8Array(m);
  const seen = new Set<string>();
  ds.edges.forEach((e: DatasetEdge, i) => {
    const u = index.get(e.a), v = index.get(e.b);
    if (u === undefined || v === undefined) throw new Error(`Edge references unknown node: ${e.a}-${e.b}`);
    if (u === v) throw new Error(`Self-loop at ${e.a}`);
    const key = u < v ? `${u}:${v}` : `${v}:${u}`;
    if (seen.has(key)) throw new Error(`Duplicate edge ${e.a}-${e.b}`);
    seen.add(key);
    if (!(e.metres > 0) || !Number.isFinite(e.metres)) throw new Error(`Edge ${e.a}-${e.b} needs a positive length`);
    if (e.metres < lowerBound(u, v) - 1e-6) throw new Error(`Edge ${e.a}-${e.b} is shorter than the straight line between its endpoints`);
    if (geo && e.shape && e.shape.length >= 2) {
      const pts = new Float64Array(e.shape.length * 2);
      e.shape.forEach(([la, lo], k) => { const [x, y] = project(la, lo); pts[2 * k] = x; pts[2 * k + 1] = y; });
      edgeShape[i] = pts;
    } else edgeShape[i] = Float64Array.of(px[u], py[u], px[v], py[v]);
    eu[i] = u; ev[i] = v; len[i] = e.metres; flags[i] = e.kind === 'stairs' ? STAIRS : 0; verified[i] = e.source === 'surveyed' ? 1 : 0;
  });
  const off = new Int32Array(n + 1);
  for (let i = 0; i < m; i++) { off[eu[i] + 1]++; off[ev[i] + 1]++; }
  for (let i = 0; i < n; i++) off[i + 1] += off[i];
  const fill = off.slice(0, n);
  const head = new Int32Array(2 * m), edgeOf = new Int32Array(2 * m);
  for (let e = 0; e < m; e++) {
    let p = fill[eu[e]]++; head[p] = ev[e]; edgeOf[p] = e;
    p = fill[ev[e]]++; head[p] = eu[e]; edgeOf[p] = e;
  }
  return {
    dataset: ds, n, m, ids: ds.nodes.map((x) => x.id), names: ds.nodes.map((x) => x.name), categories: ds.nodes.map((x) => x.category),
    index, px, py, off, head, edgeOf, eu, ev, len, flags, verified, source: ds.edges.map((e) => e.source), edgeShape, project, lowerBound,
  };
}

function assertGeo(node: DatasetNode) {
  if (!Number.isFinite(node.lat) || !Number.isFinite(node.lon) || Math.abs(node.lat!) > 90 || Math.abs(node.lon!) > 180) throw new Error(`Invalid lat/lon for ${node.id}`);
}

/** Parses the repository's schematic CSV (docs/data/campus.csv) into a simulated planar dataset. */
export function parseCampusCsv(csv: string): Dataset {
  const SCALE = 0.65;
  const nodes: DatasetNode[] = [];
  const pending: string[][] = [];
  for (const raw of csv.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const r = line.split(',');
    if (r[0] === 'node' && r.length === 6) nodes.push({ id: r[1], name: r[2], category: r[3] as Category, x: Number(r[4]) * SCALE, y: -Number(r[5]) * SCALE });
    else if (r[0] === 'edge' && r.length === 5) pending.push(r);
    else throw new Error(`Invalid dataset row: ${line}`);
  }
  const byId = new Map(nodes.map((nd) => [nd.id, nd]));
  const edges: DatasetEdge[] = pending.map((r) => {
    const a = byId.get(r[1]), b = byId.get(r[2]), mult = Number(r[3]);
    if (!a || !b || !Number.isFinite(mult) || mult < 1 || !['walk', 'stairs'].includes(r[4])) throw new Error(`Invalid edge ${r[1]}-${r[2]}`);
    // Same rule as the original Java/JS engines: ceil(straight-line * multiplier).
    return { a: r[1], b: r[2], kind: r[4] as 'walk' | 'stairs', metres: Math.ceil(Math.hypot(a.x! - b.x!, a.y! - b.y!) * mult), source: 'simulated' };
  });
  return {
    id: 'gettysburg-schematic',
    title: 'Gettysburg College schematic',
    provenance: 'simulated',
    description: 'Positions come from the original CampusFlow schematic at 0.65 m per pixel. Each path length is the straight-line distance times a winding factor.',
    metric: 'planar',
    nodes,
    edges,
  };
}

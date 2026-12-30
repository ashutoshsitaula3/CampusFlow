import { buildNetwork, haversine } from '../engine/network';
import { slugify } from '../lib/text';
import type { Category, Dataset, DatasetEdge, DatasetNode, Wheelchair } from '../engine/types';

export interface OsmNode { id: string; lat: number; lon: number; tags: Record<string, string> }
export interface OsmWay { id: string; nds: string[]; tags: Record<string, string> }
export interface OsmData { nodes: Map<string, OsmNode>; ways: OsmWay[] }

export const OSM_ATTRIBUTION = '© OpenStreetMap contributors (ODbL 1.0)';

// ------------------------------------------------------------------ parsing

type ParserCtor = new () => { parseFromString(text: string, type: string): Document };

/** Parses OSM XML (the .osm file from openstreetmap.org Export or Overpass `[out:xml]`). Needs a DOMParser. */
export function parseOsmXml(text: string, Parser: ParserCtor | undefined = (globalThis as { DOMParser?: ParserCtor }).DOMParser): OsmData {
  if (!Parser) throw new Error('No DOMParser available to read OSM XML');
  const doc = new Parser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('The file is not valid XML');
  if (!doc.documentElement || doc.documentElement.nodeName !== 'osm') throw new Error('Not an OSM XML file (missing <osm> root element)');
  const tagsOf = (el: Element) => {
    const tags: Record<string, string> = {};
    for (const t of Array.from(el.children)) if (t.nodeName === 'tag') tags[t.getAttribute('k') ?? ''] = t.getAttribute('v') ?? '';
    return tags;
  };
  const nodes = new Map<string, OsmNode>();
  const ways: OsmWay[] = [];
  for (const el of Array.from(doc.documentElement.children)) {
    if (el.nodeName === 'node') {
      const lat = Number(el.getAttribute('lat')), lon = Number(el.getAttribute('lon')), id = el.getAttribute('id') ?? '';
      if (id && Number.isFinite(lat) && Number.isFinite(lon)) nodes.set(id, { id, lat, lon, tags: tagsOf(el) });
    } else if (el.nodeName === 'way') {
      const nds = Array.from(el.children).filter((c) => c.nodeName === 'nd').map((c) => c.getAttribute('ref') ?? '');
      ways.push({ id: el.getAttribute('id') ?? '', nds, tags: tagsOf(el) });
    }
  }
  return { nodes, ways };
}

/** Parses Overpass JSON produced with `[out:json]; ...; out body; >; out skel qt;` (ways must list node ids). */
export function parseOverpassJson(json: unknown): OsmData {
  const elements = (json as { elements?: unknown[] })?.elements;
  if (!Array.isArray(elements)) throw new Error('Not Overpass JSON (missing "elements")');
  const nodes = new Map<string, OsmNode>();
  const ways: OsmWay[] = [];
  for (const raw of elements) {
    const el = raw as { type?: string; id?: number; lat?: number; lon?: number; nodes?: number[]; tags?: Record<string, string> };
    if (el.type === 'node' && Number.isFinite(el.lat) && Number.isFinite(el.lon)) nodes.set(String(el.id), { id: String(el.id), lat: el.lat!, lon: el.lon!, tags: el.tags ?? {} });
    else if (el.type === 'way' && Array.isArray(el.nodes)) ways.push({ id: String(el.id), nds: el.nodes.map(String), tags: el.tags ?? {} });
  }
  return { nodes, ways };
}

/** Detects the format from content and parses it. */
export function parseOsmText(text: string, Parser?: ParserCtor): OsmData {
  const head = text.trimStart()[0];
  if (head === '<') return parseOsmXml(text, Parser);
  if (head === '{') return parseOverpassJson(JSON.parse(text));
  throw new Error('Unrecognised file: expected OSM XML or Overpass JSON');
}

// ------------------------------------------------------------------ conversion

export interface ImportOptions {
  id: string;
  title: string;
  /** Max metres between a building entrance/centroid and the nearest path vertex for the building to become routable. */
  snapMetres?: number;
  /** Detour factor (>= 1) applied to building connector edges. A modelling assumption, flagged 'derived'. */
  connectorDetour?: number;
  /** Override the guessed category per building name. */
  categoryOverrides?: Record<string, Category>;
}

export interface ImportReport {
  waysTotal: number;
  waysWalkable: number;
  waysExcluded: Record<string, number>;
  missingNodeRefs: number;
  edgesFromOsm: number;
  duplicateEdgesDropped: number;
  stairEdges: number;
  edgesWithWheelchairTag: number;
  buildingsFound: number;
  buildingsRoutable: number;
  buildingsUnsnapped: string[];
  buildingsOutsideMainComponent: string[];
  componentsFound: number;
  nodesKept: number;
  edgesKept: number;
  totalWalkMetres: number;
  warnings: string[];
}

const WALKABLE = new Set(['footway', 'pedestrian', 'path', 'steps', 'living_street', 'residential', 'service', 'unclassified', 'tertiary', 'secondary', 'primary', 'track', 'cycleway', 'corridor', 'road', 'tertiary_link', 'secondary_link', 'primary_link']);
const FOOT_OK = new Set(['yes', 'designated', 'permissive']);

/** Returns null if walkable, otherwise the reason it is excluded. */
export function walkExclusion(tags: Record<string, string>): string | null {
  const hw = tags.highway;
  if (!hw) return 'not a highway';
  if (!WALKABLE.has(hw)) return `highway=${hw}`;
  if (tags.foot === 'no') return 'foot=no';
  const restricted = tags.access === 'no' || tags.access === 'private';
  if (restricted && !FOOT_OK.has(tags.foot ?? '')) return `access=${tags.access}`;
  if (hw === 'cycleway' && !FOOT_OK.has(tags.foot ?? '')) return 'cycleway without foot access';
  return null;
}

export function categorize(tags: Record<string, string>): Category {
  const b = tags.building ?? '', a = tags.amenity ?? '', l = tags.leisure ?? '';
  if (['dormitory', 'residential', 'apartments', 'house', 'semidetached_house', 'terrace'].includes(b)) return 'residence';
  if (['restaurant', 'cafe', 'canteen', 'food_court'].includes(a)) return 'food';
  if (['sports_centre', 'fitness_centre', 'stadium'].includes(l) || b === 'sports_hall') return 'fitness';
  if (['church', 'chapel', 'cathedral', 'religious'].includes(b) || a === 'place_of_worship') return 'student';
  if (['university', 'college', 'school', 'library'].includes(a) || ['university', 'college', 'school', 'public', 'civic'].includes(b)) return 'academic';
  return 'other';
}

const wheelchairOf = (v: string | undefined): Wheelchair | undefined => (v === 'yes' || v === 'designated' ? 'yes' : v === 'limited' ? 'limited' : v === 'no' ? 'no' : undefined);
const slug = (s: string) => slugify(s) || 'building';

interface RawEdge { a: string; b: string; metres: number; kind: 'walk' | 'stairs'; wheelchair?: Wheelchair; surface?: string; shape: [number, number][] }

export function convertOsm(data: OsmData, opt: ImportOptions): { dataset: Dataset; report: ImportReport } {
  const snap = opt.snapMetres ?? 120, detour = opt.connectorDetour ?? 1.15;
  if (!(detour >= 1)) throw new Error('connectorDetour must be >= 1');
  const report: ImportReport = {
    waysTotal: data.ways.length, waysWalkable: 0, waysExcluded: {}, missingNodeRefs: 0, edgesFromOsm: 0, duplicateEdgesDropped: 0, stairEdges: 0, edgesWithWheelchairTag: 0,
    buildingsFound: 0, buildingsRoutable: 0, buildingsUnsnapped: [], buildingsOutsideMainComponent: [], componentsFound: 0, nodesKept: 0, edgesKept: 0, totalWalkMetres: 0, warnings: [],
  };

  // 1. Walkable ways and node usage (a node used by 2+ ways, or at a way end, is a graph vertex).
  const walkable: OsmWay[] = [];
  for (const w of data.ways) {
    if (!w.tags.highway) continue; // buildings etc. are handled separately and are not "excluded paths"
    const why = walkExclusion(w.tags);
    if (why) { report.waysExcluded[why] = (report.waysExcluded[why] ?? 0) + 1; continue; }
    if (w.nds.length < 2) continue;
    walkable.push(w);
  }
  report.waysWalkable = walkable.length;
  const usage = new Map<string, number>();
  for (const w of walkable) for (const id of w.nds) usage.set(id, (usage.get(id) ?? 0) + 1);

  // 2. Split ways at vertices into edges whose length is the polyline length.
  const best = new Map<string, RawEdge>();
  for (const w of walkable) {
    let run: OsmNode[] = [];
    const flush = () => {
      if (run.length >= 2) emit(w, run);
      run = [];
    };
    const emit = (way: OsmWay, pts: OsmNode[]) => {
      let start = 0;
      for (let i = 1; i < pts.length; i++) {
        const isVertex = i === pts.length - 1 || (usage.get(pts[i].id) ?? 0) >= 2;
        if (!isVertex) continue;
        const seg = pts.slice(start, i + 1);
        start = i;
        const a = seg[0], b = seg[seg.length - 1];
        if (a.id === b.id) continue; // closed loop with no other vertex
        let len = 0;
        for (let k = 1; k < seg.length; k++) len += haversine(seg[k - 1].lat, seg[k - 1].lon, seg[k].lat, seg[k].lon);
        len = Math.ceil(len * 100) / 100; // round UP so length never drops below the straight line
        if (!(len > 0)) continue;
        const [lo, hi] = a.id < b.id ? [a, b] : [b, a];
        const key = `${lo.id}:${hi.id}`;
        const shapePts = (a.id < b.id ? seg : [...seg].reverse()).map((p) => [p.lat, p.lon] as [number, number]);
        const edge: RawEdge = { a: lo.id, b: hi.id, metres: len, kind: way.tags.highway === 'steps' ? 'stairs' : 'walk', wheelchair: wheelchairOf(way.tags.wheelchair), surface: way.tags.surface, shape: shapePts };
        const prev = best.get(key);
        if (prev) {
          report.duplicateEdgesDropped++;
          if (prev.kind === 'stairs' && edge.kind === 'walk' && edge.metres <= prev.metres * 1.5) best.set(key, edge); // prefer a step-free parallel link
          else if (edge.metres < prev.metres && !(prev.kind === 'walk' && edge.kind === 'stairs')) best.set(key, edge);
        } else best.set(key, edge);
      }
    };
    for (const id of w.nds) {
      const node = data.nodes.get(id);
      if (!node) { report.missingNodeRefs++; flush(); continue; }
      run.push(node);
    }
    flush();
  }
  report.edgesFromOsm = best.size;

  const nodes = new Map<string, DatasetNode>();
  const edges: DatasetEdge[] = [];
  const vertex = (osm: OsmNode): string => {
    const id = `n${osm.id}`;
    if (!nodes.has(id)) nodes.set(id, { id, name: '', category: 'junction', lat: osm.lat, lon: osm.lon });
    return id;
  };
  for (const e of best.values()) {
    const a = vertex(data.nodes.get(e.a)!), b = vertex(data.nodes.get(e.b)!);
    edges.push({ a, b, kind: e.kind, metres: e.metres, source: 'osm', wheelchair: e.wheelchair, surface: e.surface, shape: e.shape });
    if (e.kind === 'stairs') report.stairEdges++;
    if (e.wheelchair) report.edgesWithWheelchairTag++;
  }

  // 3. Named buildings -> destination nodes connected to the nearest path vertex (flagged 'derived').
  const byName = new Map<string, { name: string; tags: Record<string, string>; points: { lat: number; lon: number }[] }>();
  for (const w of data.ways) {
    if (!w.tags.building || w.tags.building === 'no') continue;
    const name = (w.tags.name ?? w.tags['name:en'] ?? '').trim();
    if (!name) continue;
    const pts = [...new Set(w.nds)].map((id) => data.nodes.get(id)).filter((n): n is OsmNode => !!n);
    if (!pts.length) continue;
    const entrances = pts.filter((p) => p.tags.entrance && p.tags.entrance !== 'no');
    const candidates = entrances.length ? entrances : [{ lat: pts.reduce((s, p) => s + p.lat, 0) / pts.length, lon: pts.reduce((s, p) => s + p.lon, 0) / pts.length }];
    const entry = byName.get(name.toLowerCase());
    if (entry) entry.points.push(...candidates.map((c) => ({ lat: c.lat, lon: c.lon })));
    else byName.set(name.toLowerCase(), { name, tags: w.tags, points: candidates.map((c) => ({ lat: c.lat, lon: c.lon })) });
  }
  // Some buildings (including Gettysburg's Science Center) are mapped as points.
  for (const { tags, lat, lon } of data.nodes.values()) {
    const name = (tags.name ?? tags['name:en'] ?? '').trim();
    if (!tags.building || tags.building === 'no' || !name || byName.has(name.toLowerCase())) continue;
    byName.set(name.toLowerCase(), { name, tags, points: [{ lat, lon }] });
  }
  report.buildingsFound = byName.size;
  const vertices = [...nodes.values()];
  const usedIds = new Set<string>();
  const buildingIds: string[] = [];
  for (const b of byName.values()) {
    let bestV: DatasetNode | null = null, bestP: { lat: number; lon: number } | null = null, bestD = Infinity;
    for (const p of b.points) for (const v of vertices) {
      const d = haversine(p.lat, p.lon, v.lat!, v.lon!);
      if (d < bestD) { bestD = d; bestV = v; bestP = p; }
    }
    if (!bestV || !bestP || bestD > snap) { report.buildingsUnsnapped.push(b.name); continue; }
    let id = slug(b.name), n = 2;
    while (usedIds.has(id) || nodes.has(id)) id = `${slug(b.name)}-${n++}`;
    usedIds.add(id);
    nodes.set(id, { id, name: b.name, category: opt.categoryOverrides?.[b.name] ?? categorize(b.tags), lat: bestP.lat, lon: bestP.lon });
    const straight = haversine(bestP.lat, bestP.lon, bestV.lat!, bestV.lon!);
    edges.push({ a: id, b: bestV.id, kind: 'walk', metres: Math.max(0.01, Math.ceil(straight * detour * 100) / 100), source: 'derived' });
    buildingIds.push(id);
  }

  // 4. Keep the connected component with the most buildings (then most nodes); report what was dropped.
  const parent = new Map<string, string>();
  const find = (x: string): string => { let r = x; while (parent.get(r) !== r) r = parent.get(r)!; while (parent.get(x) !== r) { const nx = parent.get(x)!; parent.set(x, r); x = nx; } return r; };
  for (const id of nodes.keys()) parent.set(id, id);
  for (const e of edges) parent.set(find(e.a), find(e.b));
  const comp = new Map<string, { nodes: number; buildings: number }>();
  for (const id of nodes.keys()) { const r = find(id), c = comp.get(r) ?? { nodes: 0, buildings: 0 }; c.nodes++; if (buildingIds.includes(id)) c.buildings++; comp.set(r, c); }
  report.componentsFound = comp.size;
  let keep = '', bestScore: [number, number] = [-1, -1];
  for (const [r, c] of comp) if (c.buildings > bestScore[0] || (c.buildings === bestScore[0] && c.nodes > bestScore[1])) { keep = r; bestScore = [c.buildings, c.nodes]; }
  const keptNodes = [...nodes.values()].filter((n) => find(n.id) === keep);
  const keptIds = new Set(keptNodes.map((n) => n.id));
  const keptEdges = edges.filter((e) => keptIds.has(e.a) && keptIds.has(e.b));
  for (const id of buildingIds) if (!keptIds.has(id)) report.buildingsOutsideMainComponent.push(nodes.get(id)!.name);
  report.buildingsRoutable = buildingIds.filter((id) => keptIds.has(id)).length;
  report.nodesKept = keptNodes.length; report.edgesKept = keptEdges.length;
  report.totalWalkMetres = Math.round(keptEdges.reduce((s, e) => s + e.metres, 0));

  if (!keptNodes.length) report.warnings.push('No walkable network was found in the input.');
  if (report.buildingsFound === 0) report.warnings.push('No named buildings found: nothing can be chosen as a start or destination.');
  if (report.buildingsUnsnapped.length) report.warnings.push(`${report.buildingsUnsnapped.length} building(s) are farther than ${snap} m from any path and were left out.`);
  if (report.buildingsOutsideMainComponent.length) report.warnings.push(`${report.buildingsOutsideMainComponent.length} building(s) connect only to a disconnected path fragment and were left out.`);
  if (report.missingNodeRefs) report.warnings.push(`${report.missingNodeRefs} way node reference(s) point outside the export; paths were cut there. Export a slightly larger area to avoid gaps.`);
  report.warnings.push('Accessibility attributes come only from OSM tags (wheelchair, steps). Absence of a tag means unknown, not accessible.');

  const dataset: Dataset = {
    id: opt.id,
    title: opt.title,
    provenance: 'osm-import',
    description: 'Pedestrian network imported from OpenStreetMap. Path geometry is community-mapped and has not been independently verified. Building connector segments are derived from straight-line distance and are modelled.',
    metric: 'geo',
    attribution: OSM_ATTRIBUTION,
    nodes: keptNodes,
    edges: keptEdges,
  };
  buildNetwork(dataset); // validates every invariant the router relies on; throws on violation
  return { dataset, report };
}

export function reportToMarkdown(r: ImportReport): string {
  const excluded = Object.entries(r.waysExcluded).map(([k, v]) => `${k}: ${v}`).join(', ') || 'none';
  return [
    '| Item | Count |', '|---|---:|',
    `| Ways in file | ${r.waysTotal} |`, `| Walkable ways used | ${r.waysWalkable} |`, `| Ways excluded | ${excluded} |`,
    `| Edges from OSM | ${r.edgesFromOsm} (${r.stairEdges} stairs, ${r.edgesWithWheelchairTag} with a wheelchair tag) |`,
    `| Parallel duplicate edges dropped | ${r.duplicateEdgesDropped} |`, `| Node references missing from the file | ${r.missingNodeRefs} |`,
    `| Named buildings found / routable | ${r.buildingsFound} / ${r.buildingsRoutable} |`, `| Connected components found | ${r.componentsFound} |`,
    `| Nodes / edges kept | ${r.nodesKept} / ${r.edgesKept} |`, `| Total path length kept | ${r.totalWalkMetres} m |`,
    ...(r.buildingsUnsnapped.length ? [`| Buildings too far from any path | ${r.buildingsUnsnapped.join(', ')} |`] : []),
    ...(r.buildingsOutsideMainComponent.length ? [`| Buildings in a disconnected fragment | ${r.buildingsOutsideMainComponent.join(', ')} |`] : []),
    '', ...r.warnings.map((w) => `- ${w}`),
  ].join('\n');
}

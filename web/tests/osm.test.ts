import { describe, expect, it } from 'vitest';
import fixture from './fixtures/mini-campus.osm?raw';
import { buildNetwork } from '../src/engine/network';
import { avoidStairs, distanceCosts } from '../src/engine/costs';
import { search } from '../src/engine/search';
import { categorize, convertOsm, parseOsmText, parseOsmXml, parseOverpassJson, reportToMarkdown, walkExclusion, OSM_ATTRIBUTION } from '../src/import/osm';

const R = 6_371_008.8;
const rad = (d: number) => (d * Math.PI) / 180;
/** Independent closed-form distances for the axis-aligned edges of the fixture (no shared code with the importer). */
const northSouth = (dLatDeg: number) => R * rad(dLatDeg);
const eastWest = (dLonDeg: number, latDeg: number) => R * Math.cos(rad(latDeg)) * rad(dLonDeg);

const data = parseOsmXml(fixture);
const { dataset, report } = convertOsm(data, { id: 'fixture', title: 'Fixture' });
const net = buildNetwork(dataset);
const id = (name: string) => net.index.get(name)!;

describe('OSM XML parsing', () => {
  it('reads nodes, ways and tags', () => {
    expect(data.nodes.size).toBeGreaterThan(30);
    expect(data.nodes.get('102')!.tags.entrance).toBe('main');
    expect(data.ways.find((w) => w.id === '1004')!.tags).toMatchObject({ highway: 'path', wheelchair: 'yes', surface: 'asphalt' });
  });
  it('rejects non-OSM and malformed input with clear errors', () => {
    expect(() => parseOsmXml('<html></html>')).toThrow(/Not an OSM XML/);
    expect(() => parseOsmXml('<osm><node')).toThrow(/not valid XML/);
    expect(() => parseOsmText('hello')).toThrow(/Unrecognised/);
    expect(() => parseOverpassJson({})).toThrow(/Overpass/);
  });
  it('Overpass JSON yields the same dataset as the equivalent XML', () => {
    const elements = [
      ...[...data.nodes.values()].map((n) => ({ type: 'node', id: Number(n.id), lat: n.lat, lon: n.lon, tags: n.tags })),
      ...data.ways.map((w) => ({ type: 'way', id: Number(w.id), nodes: w.nds.map(Number), tags: w.tags })),
    ];
    const fromJson = convertOsm(parseOsmText(JSON.stringify({ elements })), { id: 'fixture', title: 'Fixture' });
    expect(fromJson.report).toEqual(report);
    expect(fromJson.dataset.edges.map((e) => [e.a, e.b, e.metres])).toEqual(dataset.edges.map((e) => [e.a, e.b, e.metres]));
  });
});

describe('walkability rules', () => {
  it('excludes motorways, foot=no, private access and cycleways without foot access', () => {
    expect(walkExclusion({ highway: 'motorway' })).toMatch(/motorway/);
    expect(walkExclusion({ highway: 'footway', foot: 'no' })).toBe('foot=no');
    expect(walkExclusion({ highway: 'footway', access: 'private' })).toBe('access=private');
    expect(walkExclusion({ highway: 'cycleway' })).toMatch(/cycleway/);
    expect(walkExclusion({ building: 'yes' })).toBe('not a highway');
  });
  it('allows explicit foot access to override private access, and shared cycleways', () => {
    expect(walkExclusion({ highway: 'footway', access: 'private', foot: 'permissive' })).toBeNull();
    expect(walkExclusion({ highway: 'cycleway', foot: 'designated' })).toBeNull();
    expect(walkExclusion({ highway: 'service' })).toBeNull();
  });
  it('guesses categories from tags', () => {
    expect(categorize({ building: 'dormitory' })).toBe('residence');
    expect(categorize({ building: 'chapel' })).toBe('student');
    expect(categorize({ amenity: 'cafe', building: 'yes' })).toBe('food');
    expect(categorize({ building: 'yes' })).toBe('other');
  });
});

describe('conversion of the fixture', () => {
  it('counts ways, exclusions and missing references exactly', () => {
    expect(report.waysTotal).toBe(18);
    expect(report.waysWalkable).toBe(8);
    expect(report.waysExcluded).toEqual({ 'highway=motorway': 1, 'foot=no': 1, 'access=private': 1, 'cycleway without foot access': 1 });
    expect(report.missingNodeRefs).toBe(1);
    expect(report.duplicateEdgesDropped).toBe(1);
  });

  it('splits at intersections only and keeps the shorter of two parallel links', () => {
    expect(report.edgesFromOsm).toBe(7);
    expect(report.stairEdges).toBe(1);
    expect(report.edgesWithWheelchairTag).toBe(1);
    const e = (a: string, b: string) => dataset.edges.find((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a))!;
    expect(e('n1', 'n3').metres).toBeCloseTo(northSouth(0.0006), 1);
    expect(e('n1', 'n3').shape).toHaveLength(3); // geometry through the interior node is retained for drawing
    expect(e('n3', 'n4').metres).toBeCloseTo(eastWest(0.001, 40.0006), 1);
    expect(e('n3', 'n4').shape).toHaveLength(2); // the longer bent parallel way was dropped
    expect(e('n3', 'n5')).toMatchObject({ kind: 'stairs', source: 'osm' });
    expect(e('n5', 'n6')).toMatchObject({ wheelchair: 'yes', surface: 'asphalt', kind: 'walk' });
  });

  it('keeps named buildings, merges same-name parts, and reports what it dropped and why', () => {
    expect(report.buildingsFound).toBe(4);
    expect(report.buildingsRoutable).toBe(2);
    expect(report.buildingsUnsnapped).toEqual(['Far Away Hall']);
    expect(report.buildingsOutsideMainComponent).toEqual(['Island Hall']);
    expect(report.componentsFound).toBe(2);
    expect(dataset.nodes.filter((n) => n.category !== 'junction').map((n) => n.name).sort()).toEqual(['Fixture Hall A', 'Fixture Hall B']);
    expect(report.nodesKept).toBe(8);
    expect(report.edgesKept).toBe(8);
  });

  it('uses the tagged entrance instead of the centroid', () => {
    const a = dataset.nodes.find((n) => n.name === 'Fixture Hall A')!;
    expect(a.lat).toBeCloseTo(40.00005, 7);
    expect(a.lon).toBeCloseTo(-75.00035, 7);
  });

  it('marks building connectors as derived (modelled), never as OSM or verified', () => {
    const connectors = dataset.edges.filter((e) => e.source === 'derived');
    expect(connectors).toHaveLength(2);
    expect(dataset.edges.some((e) => e.source === 'surveyed')).toBe(false);
    expect([...net.verified].every((v) => v === 0)).toBe(true);
    expect(dataset.provenance).toBe('osm-import');
    expect(dataset.attribution).toBe(OSM_ATTRIBUTION);
  });

  it('produces a network whose edges are never shorter than the straight line (A* stays admissible)', () => {
    for (let e = 0; e < net.m; e++) expect(net.len[e]).toBeGreaterThanOrEqual(net.lowerBound(net.eu[e], net.ev[e]) - 1e-6);
  });

  it('routes between the two buildings with all algorithms agreeing, and the route length is correct', () => {
    const s = id('fixture-hall-a'), t = id('fixture-hall-b');
    const costs = distanceCosts(net);
    const results = (['dijkstra', 'astar', 'bidirectional'] as const).map((a) => search(net, s, t, costs, a));
    for (const r of results) { expect(r.found).toBe(true); expect(r.cost).toBeCloseTo(results[0].cost, 6); }
    expect(results[0].nodes.map((n) => net.ids[n])).toEqual(['fixture-hall-a', 'n1', 'n3', 'n4', 'n6', 'n7', 'fixture-hall-b']);
    const connectorA = net.len[net.edgeOf[net.off[id('fixture-hall-a')]]];
    expect(connectorA).toBeGreaterThan(30); // ~30.3 m straight line x 1.15 detour
    expect(connectorA).toBeLessThan(40);
  });

  it('avoid-stairs forces the detour around the steps', () => {
    const s = id('n3'), t = id('n5');
    const straight = Math.hypot(northSouth(0.0006), eastWest(0.0004, 40.0009)); // steps run diagonally from n3 to n5
    expect(search(net, s, t, distanceCosts(net), 'dijkstra').cost).toBeCloseTo(straight, 1);
    const detour = search(net, s, t, avoidStairs(net, distanceCosts(net)), 'dijkstra');
    expect(detour.cost).toBeCloseTo(eastWest(0.001, 40.0006) + northSouth(0.0006) + eastWest(0.0014, 40.0012), 1);
    expect(detour.nodes.map((n) => net.ids[n])).toEqual(['n3', 'n4', 'n6', 'n5']);
  });

  it('is deterministic', () => {
    expect(convertOsm(parseOsmXml(fixture), { id: 'fixture', title: 'Fixture' }).dataset).toEqual(dataset);
  });

  it('honours the snap distance and category overrides', () => {
    const wide = convertOsm(data, { id: 'w', title: 'w', snapMetres: 100_000, categoryOverrides: { 'Fixture Hall A': 'fitness' } });
    expect(wide.report.buildingsUnsnapped).toEqual([]);
    expect(wide.dataset.nodes.find((n) => n.name === 'Fixture Hall A')!.category).toBe('fitness');
    const tight = convertOsm(data, { id: 't', title: 't', snapMetres: 5 });
    expect(tight.report.buildingsRoutable).toBe(0);
    expect(tight.report.warnings.join(' ')).toMatch(/left out/);
  });

  it('rejects an invalid connector detour and handles an empty input without crashing', () => {
    expect(() => convertOsm(data, { id: 'x', title: 'x', connectorDetour: 0.9 })).toThrow(/>= 1/);
    expect(() => convertOsm({ nodes: new Map(), ways: [] }, { id: 'e', title: 'e' })).toThrow(/no nodes/i);
  });

  it('renders a readable report', () => {
    const md = reportToMarkdown(report);
    expect(md).toContain('Far Away Hall');
    expect(md).toContain('Accessibility attributes come only from OSM tags');
  });
});

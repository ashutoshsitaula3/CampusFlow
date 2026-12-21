// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { boundsOf, fitView, niceLength, panBy, placeLabels, pointSegment, screenToWorld, worldToScreen, zoomAt } from '../src/lib/viewport';
import { fmtDelta, fmtMetres, fmtMinutes, plural } from '../src/lib/format';
import { loadJson, saveJson, isStringArray } from '../src/lib/storage';
import { edgeAny, nearestBuilding, nearestEdge, pathPoints, routeStats } from '../src/lib/geometry';
import { buildNetwork, parseCampusCsv } from '../src/engine/network';
import { search } from '../src/engine/search';
import { distanceCosts } from '../src/engine/costs';
import { upcomingReminders } from '../src/lib/reminders';
import { planDay, parseClock, type ClassEvent } from '../src/engine/schedule';

const net = buildNetwork(parseCampusCsv(readFileSync(new URL('../../docs/data/campus.csv', import.meta.url), 'utf8')));

describe('viewport math', () => {
  const W = 800, H = 600;
  it('round-trips world and screen coordinates', () => {
    const v = { cx: 120, cy: -40, scale: 2.5 };
    const [sx, sy] = worldToScreen(v, W, H, 300, 75);
    const [x, y] = screenToWorld(v, W, H, sx, sy);
    expect(x).toBeCloseTo(300, 9);
    expect(y).toBeCloseTo(75, 9);
  });
  it('draws north up: larger world y is higher on screen', () => {
    const v = { cx: 0, cy: 0, scale: 1 };
    expect(worldToScreen(v, W, H, 0, 10)[1]).toBeLessThan(worldToScreen(v, W, H, 0, 0)[1]);
  });
  it('fitView contains every point with padding', () => {
    const b = boundsOf(net.px, net.py);
    const v = fitView(b, W, H, 40);
    for (let i = 0; i < net.n; i++) {
      const [sx, sy] = worldToScreen(v, W, H, net.px[i], net.py[i]);
      expect(sx).toBeGreaterThanOrEqual(39.9); expect(sx).toBeLessThanOrEqual(W - 39.9);
      expect(sy).toBeGreaterThanOrEqual(39.9); expect(sy).toBeLessThanOrEqual(H - 39.9);
    }
  });
  it('fitView with per-side padding keeps every point inside the free rectangle and centres on it', () => {
    const b = boundsOf(net.px, net.py);
    const pad = { left: 30, right: 150, top: 50, bottom: 20 };
    const v = fitView(b, W, H, pad);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < net.n; i++) {
      const [sx, sy] = worldToScreen(v, W, H, net.px[i], net.py[i]);
      minX = Math.min(minX, sx); maxX = Math.max(maxX, sx); minY = Math.min(minY, sy); maxY = Math.max(maxY, sy);
    }
    expect(minX).toBeGreaterThanOrEqual(pad.left - 1e-6); expect(maxX).toBeLessThanOrEqual(W - pad.right + 1e-6);
    expect(minY).toBeGreaterThanOrEqual(pad.top - 1e-6); expect(maxY).toBeLessThanOrEqual(H - pad.bottom + 1e-6);
    // the content is centred in the free rectangle on both axes, and touches it on the tighter axis
    expect((minX + maxX) / 2).toBeCloseTo(pad.left + (W - pad.left - pad.right) / 2, 6);
    expect((minY + maxY) / 2).toBeCloseTo(pad.top + (H - pad.top - pad.bottom) / 2, 6);
    const fillsX = Math.abs(maxX - minX - (W - pad.left - pad.right)) < 1e-6, fillsY = Math.abs(maxY - minY - (H - pad.top - pad.bottom)) < 1e-6;
    expect(fillsX || fillsY).toBe(true);
  });
  it('a numeric padding behaves like the same padding on all four sides', () => {
    const b = boundsOf(net.px, net.py);
    expect(fitView(b, W, H, 40)).toEqual(fitView(b, W, H, { left: 40, right: 40, top: 40, bottom: 40 }));
  });
  it('zoomAt keeps the point under the cursor fixed and clamps the scale', () => {
    const v = { cx: 10, cy: 20, scale: 1.7 };
    const [wx, wy] = screenToWorld(v, W, H, 610, 140);
    const z = zoomAt(v, W, H, 610, 140, 1.5);
    const [sx, sy] = worldToScreen(z, W, H, wx, wy);
    expect(sx).toBeCloseTo(610, 9); expect(sy).toBeCloseTo(140, 9);
    expect(zoomAt(v, W, H, 0, 0, 1e9).scale).toBeLessThanOrEqual(40);
    expect(zoomAt(v, W, H, 0, 0, 1e-9).scale).toBeGreaterThanOrEqual(0.02);
  });
  it('panBy moves the content with the pointer', () => {
    const v = { cx: 0, cy: 0, scale: 2 };
    const p = panBy(v, 40, -20);
    const [sx, sy] = worldToScreen(p, W, H, 0, 0);
    expect(sx).toBeCloseTo(W / 2 + 40, 9); expect(sy).toBeCloseTo(H / 2 - 20, 9);
  });
  it('niceLength returns 1, 2 or 5 times a power of ten that fits', () => {
    for (const [max, want] of [[0.9, 0.5], [1, 1], [1.9, 1], [2, 2], [4.99, 2], [5, 5], [73, 50], [199, 100], [250, 200], [999, 500]] as const) expect(niceLength(max)).toBeCloseTo(want, 9);
  });
  it('placeLabels keeps high priority labels and drops overlapping ones', () => {
    const shown = placeLabels([
      { id: 'a', x: 0, y: 0, w: 50, h: 12, priority: 1 },
      { id: 'b', x: 20, y: 4, w: 50, h: 12, priority: 5 },
      { id: 'c', x: 200, y: 0, w: 50, h: 12, priority: 0 },
    ]);
    expect([...shown].sort()).toEqual(['b', 'c']);
  });
  it('pointSegment measures distance to the segment, not the infinite line', () => {
    expect(pointSegment(5, 3, 0, 0, 10, 0)).toBeCloseTo(3, 9);
    expect(pointSegment(13, 4, 0, 0, 10, 0)).toBeCloseTo(5, 9);
    expect(pointSegment(1, 1, 2, 2, 2, 2)).toBeCloseTo(Math.SQRT2, 9);
  });
});

describe('formatting', () => {
  it('formats distances, whole minutes (rounded up), plurals and deltas', () => {
    expect(fmtMetres(394)).toBe('394 m');
    expect(fmtMetres(1234)).toBe('1.23 km');
    expect(fmtMinutes(4.2)).toBe('5 min');
    expect(fmtMinutes(0)).toBe('1 min');
    expect(fmtMinutes(61)).toBe('1 h 1 min');
    expect(plural(1, 'class', 'classes')).toBe('1 class');
    expect(plural(2, 'class', 'classes')).toBe('2 classes');
    expect(fmtDelta(41.6)).toBe('+42 m');
    expect(fmtDelta(-8)).toBe('-8 m');
    expect(fmtDelta(0.2)).toBe('same length');
  });
});

describe('safe storage', () => {
  it('falls back when storage is missing, corrupt, or fails validation', () => {
    expect(loadJson('k', ['x'], isStringArray)).toEqual(['x']); // node has no localStorage
    const store = new Map<string, string>();
    (globalThis as unknown as { localStorage: Storage }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); }, clear: () => store.clear(), key: () => null, length: 0 };
    expect(saveJson('k', ['a', 'b'])).toBe(true);
    expect(loadJson('k', [], isStringArray)).toEqual(['a', 'b']);
    store.set('k', '{not json');
    expect(loadJson('k', ['fallback'], isStringArray)).toEqual(['fallback']);
    store.set('k', JSON.stringify([1, 2]));
    expect(loadJson('k', ['fallback'], isStringArray)).toEqual(['fallback']);
    globalThis.localStorage.setItem = () => { throw new Error('quota'); };
    expect(saveJson('k', ['z'])).toBe(false);
  });
});

describe('geometry', () => {
  const id = (n: string) => net.index.get(n)!;
  it('builds the drawn route polyline from the node path', () => {
    const r = search(net, id('hanson'), id('science'), distanceCosts(net), 'astar');
    const pts = pathPoints(net, r.nodes);
    expect(pts.length).toBe(2 * r.nodes.length); // one point per node for straight schematic edges
    expect(pts[0]).toBeCloseTo(net.px[id('hanson')], 9);
    expect(pts[pts.length - 2]).toBeCloseTo(net.px[id('science')], 9);
  });
  it('finds the nearest edge to a point, and none when far away', () => {
    const e = edgeAny(net, id('library'), id('penn'));
    const mx = (net.px[id('library')] + net.px[id('penn')]) / 2, my = (net.py[id('library')] + net.py[id('penn')]) / 2;
    expect(nearestEdge(net, mx, my, 5)).toBe(e);
    expect(nearestEdge(net, 1e6, 1e6, 5)).toBe(-1);
  });
  it('summarises a route by data source: the schematic is 100% simulated and 0% verified', () => {
    const r = search(net, id('hanson'), id('science'), distanceCosts(net), 'astar');
    const s = routeStats(net, r.nodes);
    expect(s.metres).toBe(394);
    expect(s.bySource.simulated).toBe(394);
    expect(s.verifiedFraction).toBe(0);
  });
  it('counts stair metres when a route uses stairs', () => {
    const r = search(net, id('library'), id('penn'), distanceCosts(net), 'astar');
    const s = routeStats(net, r.nodes);
    expect(s.stairSegments).toBe(1);
    expect(s.stairsMetres).toBeGreaterThan(0);
  });
  it('GPS lookup is unavailable for schematic datasets', () => {
    expect(nearestBuilding(net, 39.83, -77.23, 500)).toBeNull();
  });
});

describe('departure reminders', () => {
  const ev = (title: string, building: string, start: string, end: string): ClassEvent => ({ id: title, title, buildingId: building, day: 0, start: parseClock(start), end: parseClock(end) });
  const legs = planDay([ev('Lib', 'library', '08:00', '09:00'), ev('CS', 'science', '10:30', '11:30'), ev('Lunch', 'dining', '12:30', '13:00')], { net, bufferMinutes: 5 });
  it('only includes walks whose reminder time has not passed, sorted by time', () => {
    const all = upcomingReminders(legs, 2, 0, (b) => net.names[net.index.get(b!)!]);
    expect(all.map((r) => r.id)).toEqual(['CS', 'Lunch']);
    expect(all[0].atMinute).toBe(legs[1].leaveBy! - 2);
    const later = upcomingReminders(legs, 2, legs[1].leaveBy! - 1, (b) => net.names[net.index.get(b!)!]);
    expect(later.map((r) => r.id)).toEqual(['Lunch']);
    expect(all[0].message).toMatch(/^Leave by \d\d:\d\d for CS at Science Center$/);
  });
});

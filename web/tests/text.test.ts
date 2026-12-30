// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { normalizeText, slugify } from '../src/lib/text';
import { buildAliasTable, matchBuilding } from '../src/engine/schedule';
import { buildNetwork } from '../src/engine/network';
import type { Dataset } from '../src/engine/types';

describe('normalizeText', () => {
  it('lower-cases, strips accents and punctuation, collapses spaces', () => {
    expect(normalizeText('  Café,  Hall #2 ')).toBe('cafe hall 2');
    expect(normalizeText('École')).toBe('ecole');
    expect(normalizeText('Weidensall—Hall')).toBe('weidensall hall');
  });
  it('is idempotent', () => {
    for (const s of ['Café Gettysburg', 'A&B Hall', '  x  ']) expect(normalizeText(normalizeText(s))).toBe(normalizeText(s));
  });
  it('slugify gives identifier-safe ids without stray hyphens', () => {
    expect(slugify('École Hall')).toBe('ecole-hall');
    expect(slugify('  --Café / Bar--  ')).toBe('cafe-bar');
    expect(slugify('???')).toBe('');
  });
});

describe('building matching with accents', () => {
  const ds: Dataset = {
    id: 't', title: 't', provenance: 'simulated', description: '', metric: 'planar',
    nodes: [{ id: 'cafe', name: 'Café Gettysburg', category: 'food', x: 0, y: 0 }, { id: 'hall', name: 'Penn Hall', category: 'academic', x: 100, y: 0 }],
    edges: [{ a: 'cafe', b: 'hall', kind: 'walk', metres: 100, source: 'simulated' }],
  };
  const aliases = buildAliasTable(buildNetwork(ds));
  it('finds an accented building from unaccented calendar text and the reverse', () => {
    expect(matchBuilding('Cafe Gettysburg, main floor', aliases)).toBe('cafe');
    expect(matchBuilding('Café Gettysburg', aliases)).toBe('cafe');
    expect(matchBuilding('Penn Hall 12', aliases)).toBe('hall');
  });
});

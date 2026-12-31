// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Checks the colour tokens in src/styles.css against WCAG 2.2 contrast minimums in both themes:
 * 4.5:1 for text (1.4.3) and 3:1 for graphics and control boundaries (1.4.11).
 * The pairs below are the combinations the stylesheet actually uses; add a pair when you add a use.
 */
const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');

function tokens(block: RegExpMatchArray | null): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of (block?.[1] ?? '').matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) out[m[1]] = m[2].toLowerCase();
  return out;
}
const themes: Record<string, Record<string, string>> = {
  light: tokens(css.match(/:root,\s*\[data-theme='light'\]\s*\{([^}]*)\}/)),
  dark: tokens(css.match(/\[data-theme='dark'\]\s*\{([^}]*)\}/)),
};

function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

type Pair = [fg: string, bg: string, min: number, use: string];
const TEXT = 4.5, GRAPHIC = 3;
const PAIRS: Pair[] = [
  ['ink', 'ground', TEXT, 'masthead text'], ['ink', 'paper', TEXT, 'panel text'], ['ink', 'paper-2', TEXT, 'banner text'], ['ink', 'map-bg', TEXT, 'map labels'],
  ['ink-2', 'ground', TEXT, 'secondary text on masthead'], ['ink-2', 'paper', TEXT, 'notes and placeholders'], ['ink-2', 'paper-2', TEXT, 'banner notes'], ['ink-2', 'map-bg', TEXT, 'scale note'],
  ['link', 'paper', TEXT, 'quiet buttons'], ['link', 'paper-2', TEXT, 'quiet button hover'],
  ['on-sign', 'sign', TEXT, 'sign and primary buttons'],
  ['on-route', 'route', TEXT, 'destination marker glyph'],
  ['paper', 'ink', TEXT, 'selected segments, day pills, toast, map banner'],
  ['warn', 'paper', TEXT, 'warning notes'], ['bad', 'paper', TEXT, 'error notes'], ['bad', 'paper-2', TEXT, 'error notes in banners'], ['ok', 'paper', TEXT, 'walk fits'], ['warn', 'paper-2', TEXT, 'warning in banners'],
  ['on-bad', 'bad', TEXT, 'conflict flag'],
  ['link', 'map-bg', TEXT, 'attribution links'],
  // graphics and control boundaries
  ['control', 'paper', GRAPHIC, 'input and button borders'], ['control', 'ground', GRAPHIC, 'theme button border'],
  ['route', 'map-bg', GRAPHIC, 'route line'], ['route', 'paper', GRAPHIC, 'tab indicator and favourite icon'],
  ['line-surveyed', 'map-bg', GRAPHIC, 'surveyed paths'], ['line-osm', 'map-bg', GRAPHIC, 'OpenStreetMap paths'], ['line-derived', 'map-bg', GRAPHIC, 'modelled connectors'], ['line-sim', 'map-bg', GRAPHIC, 'simulated paths'],
  ['line-surveyed', 'paper', GRAPHIC, 'data bar and legend samples'], ['line-osm', 'paper', GRAPHIC, 'data bar and legend samples'], ['line-derived', 'paper', GRAPHIC, 'data bar and legend samples'], ['line-sim', 'paper', GRAPHIC, 'data bar and legend samples'],
  ['trace-fwd', 'map-bg', GRAPHIC, 'search trace'], ['trace-back', 'map-bg', GRAPHIC, 'search trace, backward'],
  ['bad', 'map-bg', GRAPHIC, 'closed paths'],
  ['focus', 'paper', GRAPHIC, 'focus ring'], ['focus', 'map-bg', GRAPHIC, 'focus ring on the map'],
  ['paper', 'route', TEXT, 'first walker badge'],
  ['paper', 'line-surveyed', TEXT, 'second walker badge'],
  ['ok', 'map-bg', GRAPHIC, 'third walker path'],
  ['warn', 'map-bg', GRAPHIC, 'fourth walker path'],
  ['ink', 'map-bg', GRAPHIC, 'neatline and building outlines'],
];

describe('theme tokens', () => {
  it('both themes define the same tokens', () => {
    expect(Object.keys(themes.dark).sort()).toEqual(Object.keys(themes.light).sort());
    expect(Object.keys(themes.light).length).toBeGreaterThan(20);
  });

  it('every var() used in the stylesheet is defined', () => {
    const defined = new Set([...Object.keys(themes.light), 'hard-shadow', 'font', 'font-display', 'panel-w', 'masthead-h', 'len', 'w']);
    // Walker colours are scoped aliases of theme tokens, not global colours.
    const aliases = [...css.matchAll(/\.p[0-4] \{ --walker: var\(--([a-z-]+)\); \}/g)];
    expect(aliases).toHaveLength(5);
    for (const alias of aliases) expect(defined.has(alias[1])).toBe(true);
    defined.add('walker');
    const used = [...css.matchAll(/var\(--([a-z0-9-]+)/g)].map((m) => m[1]);
    expect(used.filter((u) => !defined.has(u))).toEqual([]);
  });

  for (const theme of ['light', 'dark'] as const) {
    describe(theme, () => {
      for (const [fg, bg, min, use] of PAIRS) {
        it(`${fg} on ${bg} is at least ${min}:1 (${use})`, () => {
          const a = themes[theme][fg], b = themes[theme][bg];
          expect(a, `missing token --${fg}`).toBeDefined();
          expect(b, `missing token --${bg}`).toBeDefined();
          const ratio = contrast(a, b);
          expect(ratio, `${a} on ${b} is ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(min);
        });
      }
    });
  }

  it('the contrast function matches known values', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrast('#767676', '#ffffff')).toBeCloseTo(4.54, 2);
    expect(contrast('#ffffff', '#ffffff')).toBeCloseTo(1, 9);
  });
});

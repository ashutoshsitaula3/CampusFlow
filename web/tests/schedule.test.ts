// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildNetwork, parseCampusCsv } from '../src/engine/network';
import { buildAliasTable, detectConflicts, formatClock, matchBuilding, parseClock, parseIcs, planDay, summarize, type ClassEvent } from '../src/engine/schedule';

const net = buildNetwork(parseCampusCsv(readFileSync(new URL('../../docs/data/campus.csv', import.meta.url), 'utf8')));
const aliases = buildAliasTable(net, { cub: 'cub', union: 'cub', library: 'library', musselman: 'library', science: 'science' });
let n = 0;
const ev = (title: string, building: string | null, start: string, end: string, day = 0): ClassEvent => ({ id: `e${n++}`, title, buildingId: building, day, start: parseClock(start), end: parseClock(end) });

describe('clock helpers', () => {
  it('round-trips and validates', () => {
    expect(formatClock(parseClock('09:05'))).toBe('09:05');
    expect(formatClock(-10)).toBe('23:50');
    expect(() => parseClock('24:00')).toThrow();
    expect(() => parseClock('9am')).toThrow();
  });
});

describe('conflict detection', () => {
  it('flags overlaps on the same day only and ignores back-to-back classes', () => {
    const a = ev('A', 'library', '09:00', '10:00'), b = ev('B', 'science', '09:30', '10:30'), c = ev('C', 'penn', '10:00', '11:00'), d = ev('D', 'penn', '09:00', '10:00', 1);
    const out = detectConflicts([a, b, c, d]);
    const pairs = out.map((x) => `${x.a.title}${x.b.title}:${x.overlapMinutes}`).sort();
    expect(pairs).toEqual(['AB:30', 'BC:30']);
  });
});

describe('walking-time checks between classes', () => {
  it('computes departure time = start - buffer - walk and marks a roomy gap ok', () => {
    const legs = planDay([ev('Lib', 'library', '08:00', '09:00'), ev('CS', 'science', '10:30', '11:30')], { net, bufferMinutes: 5, metresPerSecond: 1.34 });
    const leg = legs[1];
    expect(leg.status).toBe('ok');
    expect(leg.leaveBy).toBe(parseClock('10:30') - 5 - leg.walkMinutes);
    expect(leg.slackMinutes).toBe(leg.leaveBy! - parseClock('09:00'));
    expect(leg.walkMinutes).toBe(Math.ceil(leg.distanceMetres / 1.34 / 60));
  });

  it('detects insufficient time when the walk is longer than the gap', () => {
    const legs = planDay([ev('Gym', 'jaeger', '09:00', '10:00'), ev('Chapel', 'chapel', '10:02', '11:00')], { net });
    expect(legs[1].status).toBe('insufficient');
    expect(legs[1].slackMinutes!).toBeLessThan(0);
  });

  it('distinguishes tight (arrives, but inside the buffer) from insufficient', () => {
    const probe = planDay([ev('A', 'library', '09:00', '10:00'), ev('B', 'penn', '12:00', '13:00')], { net, bufferMinutes: 0 })[1];
    const tightStart = 10 * 60 + probe.walkMinutes + 2; // arrives 2 minutes before start, buffer is 5
    const legs = planDay([ev('A', 'library', '09:00', '10:00'), { ...ev('B', 'penn', '00:00', '01:00'), start: tightStart, end: tightStart + 60 }], { net, bufferMinutes: 5 });
    expect(legs[1].status).toBe('tight');
  });

  it('handles same building, unknown location, and walks from a starting building', () => {
    const legs = planDay([ev('A', 'library', '09:00', '10:00'), ev('B', 'library', '10:10', '11:00'), ev('C', null, '11:30', '12:00')], { net, originId: 'hanson' });
    expect(legs[0].distanceMetres).toBeGreaterThan(0);
    expect(legs[1].status).toBe('same-building');
    expect(legs[2].status).toBe('unknown-location');
  });

  it('stair avoidance and closures change the walk; crowd model never shortens it', () => {
    const base = planDay([ev('A', 'library', '09:00', '09:50'), ev('B', 'penn', '10:00', '11:00')], { net });
    const noStairs = planDay([ev('A', 'library', '09:00', '09:50'), ev('B', 'penn', '10:00', '11:00')], { net, avoidStairs: true });
    expect(noStairs[1].distanceMetres).toBeGreaterThan(base[1].distanceMetres);
    const crowd = planDay([ev('A', 'library', '09:00', '09:50'), ev('B', 'penn', '10:00', '11:00')], { net, crowdAmplitude: 0.5 });
    expect(crowd[1].walkMinutes).toBeGreaterThanOrEqual(base[1].walkMinutes);
    expect(crowd[1].leaveBy!).toBeLessThanOrEqual(base[1].leaveBy!);
  });

  it('summarises a day', () => {
    const s = summarize(planDay([ev('A', 'library', '09:00', '10:00'), ev('B', 'science', '10:05', '11:00'), ev('C', 'chapel', '11:05', '12:00')], { net }));
    expect(s.walks).toBe(2);
    expect(s.metres).toBeGreaterThan(0);
    expect(s.problems).toBeGreaterThanOrEqual(1);
  });
});

describe('location matching', () => {
  it('matches full names, short names and aliases, and refuses ambiguity', () => {
    expect(matchBuilding('Musselman Library, Room 201', aliases)).toBe('library');
    expect(matchBuilding('Science Center 104', aliases)).toBe('science');
    expect(matchBuilding('College Union Building', aliases)).toBe('cub');
    expect(matchBuilding('Online', aliases)).toBeNull();
    expect(matchBuilding('', aliases)).toBeNull();
  });
});

const ICS = [
  'BEGIN:VCALENDAR', 'VERSION:2.0',
  'BEGIN:VEVENT', 'SUMMARY:CS 111 Intro', 'DTSTART;TZID=America/New_York:20260119T100000', 'DTEND;TZID=America/New_York:20260119T105000',
  'RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR;UNTIL=20260501T000000Z', 'LOCATION:Science Center 104', 'END:VEVENT',
  'BEGIN:VEVENT', 'SUMMARY:MATH 231\\, Calculus', 'DTSTART:20260120T150000Z', 'DTEND:20260120T163000Z', 'RRULE:FREQ=WEEKLY;BYDAY=TU,TH',
  'LOCATION:Pennsylvania ', ' Hall 12', 'END:VEVENT',
  'BEGIN:VEVENT', 'SUMMARY:Seminar', 'DTSTART:20260121T130000', 'DTEND:20260121T140000', 'LOCATION:Zoom', 'END:VEVENT',
  'BEGIN:VEVENT', 'SUMMARY:Holiday', 'DTSTART;VALUE=DATE:20260122', 'DTEND;VALUE=DATE:20260123', 'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

describe('ICS import', () => {
  const ids = (() => { let i = 0; return () => `id${i++}`; })();
  const res = parseIcs(ICS, aliases, ids);
  it('expands weekly BYDAY rules into one event per weekday', () => {
    const cs = res.events.filter((e) => e.title === 'CS 111 Intro');
    expect(cs.map((e) => e.day).sort()).toEqual([0, 2, 4]);
    expect(cs.every((e) => e.start === 600 && e.end === 650 && e.buildingId === 'science')).toBe(true);
  });
  it('converts UTC times to campus local time (EST: 15:00Z = 10:00) and unfolds long lines', () => {
    const m = res.events.filter((e) => e.title.startsWith('MATH'));
    expect(m.map((e) => e.day).sort()).toEqual([1, 3]);
    expect(m[0].start).toBe(10 * 60);
    expect(m[0].end).toBe(11 * 60 + 30);
    expect(m[0].buildingId).toBe('penn');
    expect(m[0].title).toBe('MATH 231, Calculus');
  });
  it('keeps unmatched-location events but warns; skips all-day events', () => {
    const sem = res.events.find((e) => e.title === 'Seminar')!;
    expect(sem.buildingId).toBeNull();
    expect(sem.day).toBe(2); // 2026-01-21 is a Wednesday
    expect(res.warnings.some((w) => w.includes('Seminar') && w.includes('Zoom'))).toBe(true);
    expect(res.events.some((e) => e.title === 'Holiday')).toBe(false);
    expect(res.warnings.some((w) => w.includes('Holiday'))).toBe(true);
  });
  it('returns nothing for text with no events', () => expect(parseIcs('hello', aliases).events).toEqual([]));
});

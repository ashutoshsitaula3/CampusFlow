import { expect, it } from 'vitest';
import { assessCorrection, studyReport, protocol, studyResults, studyCsv } from '../src/engine/study';

function walk(index: number, started = 1000) {
  const { from, to } = protocol[index];
  return { from, to, started, predicted: 300, actual: 350, metres: 400, pace: 80, path: [from, 'junction', to] };
}

it('excludes the reverse direction and other pace settings', () => {
  const w = walk(0);
  const result = studyResults([{ ...w, path: w.path.reverse() }, { ...walk(0), pace: 70 }]);
  expect(result.count).toBe(0);
  expect(result.stats).toBeNull();
});

it('caps each route at ten in chronological order without choosing better predictions', () => {
  const rows = Array.from({length: 10}, (_,i) => walk(1, i + 1));
  const later = { ...walk(1, 11), actual: 300 };
  const result = studyResults([later, ...rows]);
  expect(result.count).toBe(10);
  expect(result.stats?.meanAbsolute).toBe(50);
  expect(studyResults([later, ...rows.slice(1)]).stats?.meanAbsolute).toBe(45);
});

it('reports all three routes and omits raw timestamps and path identifiers', () => {
  const result = studyResults(protocol.flatMap((_,i) => Array.from({length: 10}, (_,k) => walk(i, 1767300000000+k))));
  const csv = studyCsv(result);
  expect(csv).toContain('All routes,80,30,30,50.00,50.00,30');
  expect(csv).not.toMatch(/1767300000000|junction|start_utc/);
  expect(csv.trimEnd().split('\r\n')).toHaveLength(5);
});

it('uses the first five errors only and reports a worse result honestly', () => {
  const trials = [8, 10, 12, 11, 300, -10, -10, -10, -10, -10].map((e, i) =>
    ({ ...walk(0, 1000+i), actual: 300+e }));
  const result = studyResults([...trials].reverse());
  expect(assessCorrection(result.groups[0].trials)).toEqual({offset: 11, original: 10, adjusted: 21});
  expect(studyReport(result)).toContain('| 11 | 10.0 | 21.0 | Higher |');
  expect(trials[9].predicted).toBe(300);
});

it('does not claim a correction or expose raw observations in a partial study', () => {
  const rows = Array.from({length:9}, (_,i) => walk(2, 1767300000000+i));
  expect(assessCorrection(rows)).toBeNull();
  const report = studyReport(studyResults(rows));
  expect(report).toContain('Pending ten');
  expect(report).not.toMatch(/junction|1767300000000|start_utc/);
});

it('bounds estimates at one second and supports improvements and ties', () => {
  const rows = Array.from({length:10}, (_,i) => ({...walk(1), actual:1, predicted:i<5 ? 300 : 50}));
  expect(assessCorrection(rows)).toEqual({offset:-299, original:49, adjusted:0});
  expect(studyReport(studyResults(rows.map(w => ({...w, actual:w.predicted}))))).toContain('Unchanged');
});

import { timingStats, type Prediction, type Sample } from './measure';

export const protocol = [
  { from: 'hanson-hall', to: 'science-center', label: 'Hanson Hall → Science Center' },
  { from: 'college-union-building', to: 'pennsylvania-hall', label: 'College Union Building → Pennsylvania Hall' },
  { from: 'musselman-library', to: 'the-dining-center', label: 'Musselman Library → The Dining Center' },
];
export const studyPace = 80;
export const perRoute = 10;
export const goal = protocol.length * perRoute;

export function matches(route: typeof protocol[number], walk: Prediction) {
  return walk.pace === studyPace && walk.path[0] === route.from && walk.path.at(-1) === route.to;
}

// Derive progress from the journal so removing a trial also corrects the report.
// Take the earliest retained trials, never the ones with the smallest errors.
export function studyResults(samples: Sample[]) {
  const groups = protocol.map(route => {
    const trials = samples.filter(s => matches(route, s)).sort((a,b) => a.started - b.started).slice(0, perRoute);
    return { ...route, trials, stats: timingStats(trials) };
  });
  const trials = groups.flatMap(g => g.trials);
  return { groups, count: trials.length, stats: timingStats(trials) };
}

export function studyCsv(result: ReturnType<typeof studyResults>) {
  const lines = ['route,pace_m_per_min,walks,target,mean_absolute_error_s,mean_actual_minus_predicted_s,within_60s'];
  function row(label: string, count: number, target: number, stats: ReturnType<typeof timingStats>) {
    lines.push([label, studyPace, count, target, stats?.meanAbsolute.toFixed(2), stats?.bias.toFixed(2), stats?.withinMinute].join(','));
  }
  for (const g of result.groups) row(g.label, g.trials.length, perRoute, g.stats);
  row('All routes', result.count, goal, result.stats);
  return lines.join('\r\n') + '\r\n';
}

// The study groups are sorted by departure time. Never fit the offset on the
// five later walks used to evaluate it. Leave the planner's own estimate intact.
export function assessCorrection(trials: Sample[]) {
  if (trials.length !== perRoute) return null;
  const errors = trials.slice(0, 5).map(w => w.actual - w.predicted).sort((a, b) => a - b);
  const offset = errors[2];
  const test = trials.slice(5);
  const original = timingStats(test)!.meanAbsolute;
  const adjusted = timingStats(test.map(w => ({ ...w, predicted: Math.max(1, w.predicted + offset) })))!.meanAbsolute;
  return { offset, original, adjusted };
}

export function studyReport(result: ReturnType<typeof studyResults>) {
  const lines = [
    '# CampusFlow walking-time study', '',
    `**${result.count === goal ? 'Complete' : 'In progress'}** · ${result.count} of ${goal} timed walks · ${studyPace} m/min prediction setting`, '',
    'The study uses the first ten retained stopwatch measurements per directed building pair at this pace. Routes can include different paths between the same buildings.', '',
    '## Prediction errors', '',
    '| Route | Walks | Mean absolute error (s) | Mean actual minus predicted (s) | Within 60 s |',
    '| --- | ---: | ---: | ---: | ---: |',
  ];
  function add(label: string, n: number, stats: ReturnType<typeof timingStats>) {
    lines.push(`| ${label} | ${n} | ${stats?.meanAbsolute.toFixed(1) ?? '—'} | ${stats?.bias.toFixed(1) ?? '—'} | ${stats ? stats.withinMinute + '/' + n : '—'} |`);
  }
  for (const group of result.groups) add(group.label, group.trials.length, group.stats);
  add('All walks', result.count, result.stats);
  lines.push('', 'Positive signed errors mean the walk took longer than predicted. The pooled row gives each walk equal weight.', '',
    '## Does a route-specific correction help?', '',
    'For each completed route, the median signed error from walks 1–5 is added to each prediction for walks 6–10, with a minimum of one second. Both error columns below use only those five later walks. Lower is better.', '');
  const rows: string[] = [];
  for (const group of result.groups) {
    const c = assessCorrection(group.trials);
    if (!c) continue;
    rows.push(`| ${group.label} | ${c.offset} | ${c.original.toFixed(1)} | ${c.adjusted.toFixed(1)} | ${c.adjusted < c.original ? 'Lower' : c.adjusted > c.original ? 'Higher' : 'Unchanged'} |`);
  }
  if (rows.length) lines.push('| Route | Offset (s) | Original mean absolute error (s) | Adjusted mean absolute error (s) | Adjusted error |', '| --- | ---: | ---: | ---: | --- |', ...rows);
  else lines.push('Pending ten eligible walks on one route.');
  lines.push('', '## Limits', '', 'These are manual timings stored in one browser. Delays, route choices and tap timing can affect the results. Five test walks per route provide preliminary evidence only. The planner keeps its original predictions.', '');
  return lines.join('\n');
}

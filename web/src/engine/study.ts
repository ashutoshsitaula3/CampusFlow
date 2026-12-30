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

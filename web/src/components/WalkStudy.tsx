import { useMemo, useState } from 'react';
import { clock, type Prediction, type Sample } from '../engine/measure';
import { goal, matches, perRoute, studyCsv, studyPace, studyResults } from '../engine/study';
import { download } from './DataPanel';

export type PickRoute = (from: string, to: string, pace: number) => void;

export function WalkStudy({ samples, prediction, onPick }: {
  samples: Sample[]; prediction: Prediction | null; onPick: PickRoute;
}) {
  const [open, setOpen] = useState(() => new URLSearchParams(location.search).get('view') === 'study');
  const result = useMemo(() => studyResults(samples), [samples]);
  const { count, groups, stats } = result;
  const selected = prediction && groups.find(g => matches(g, prediction));
  return <section className="study" aria-label="Walking study">
    <button type="button" className="walk-row study-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
      <span>30-walk study</span><span>{count} / {goal} <span aria-hidden="true">{open ? '−' : '+'}</span></span>
    </button>
    {open && <div className="study-body">
      <p className="note">Choose a route to load it at {studyPace} m/min. Start the timer above at the entrance and save the walk on arrival.</p>
      <p className="study-status" role="status">{count === goal ? 'All three targets reached' :
        selected && selected.trials.length < perRoute ? 'Ready for walk ' + (selected.trials.length + 1) + ' of ' + perRoute + ' on this route' :
        'Choose an unfinished route below'}</p>
      {groups.map(g => <button key={g.from} type="button" className="study-route" aria-pressed={g === selected}
        onClick={() => onPick(g.from, g.to, studyPace)}>
        <strong>{g.label}</strong>
        <span className="study-track" aria-hidden="true">{Array.from({length: perRoute}, (_, i) => <i key={i} className={i < g.trials.length ? 'done' : ''}/>)}</span>
        <span className="walk-row"><span>{g.trials.length} / {perRoute} walks</span>
          {g.stats && <span>Avg. error {clock(g.stats.meanAbsolute)}</span>}</span>
      </button>)}
      {stats && <div className="study-results">
        <strong>{count === goal ? 'Study summary' : 'Results so far'}</strong>
        <p>{clock(stats.meanAbsolute)} average absolute error · {stats.withinMinute} of {count} within one minute</p>
        <button className="btn btn-small" onClick={() => download('campusflow-study.csv', studyCsv(result), 'text/csv;charset=utf-8')}>Export study summary</button>
        <p className="note">Includes route names and totals. No timestamps or individual trips.</p>
      </div>}
      <p className="note">Counts the first ten saved timings per route in the direction shown, including previous walks at {studyPace} m/min. Other walks stay in Timing accuracy.</p>
    </div>}
  </section>;
}

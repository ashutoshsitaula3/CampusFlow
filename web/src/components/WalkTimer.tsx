import { useEffect, useRef, useState } from 'react';
import { clock, isJournal, timingStats, walkCsv, type Journal, type Prediction } from '../engine/measure';
import { usePersisted } from '../lib/storage';
import { WalkStudy, type PickRoute } from './WalkStudy';
import { download } from './DataPanel';

interface Props { onPick: PickRoute; dataset: string; prediction: Prediction | null }

function difference(error: number) {
  return error === 0 ? 'On estimate' : clock(Math.abs(error)) + (error > 0 ? ' longer' : ' faster');
}

export function WalkTimer({ dataset, prediction, onPick }: Props) {
  const [{ active, samples }, update, ok] = usePersisted<Journal>(
    'campusflow.v2.measurements.' + dataset, { active: null, samples: [] }, isJournal);
  const [now, tick] = useState(Date.now);
  const [open, expand] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState('');
  const panel = useRef<HTMLDivElement>(null);
  const [thisRoute, filterRoute] = useState(false);
  const running = active !== null && active.actual === undefined;
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => tick(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [running]);

  useEffect(() => {
    if (active && window.innerWidth <= 860) panel.current?.scrollIntoView?.({ block: 'start' });
  }, [active]);

  function start() {
    if (!prediction) return;
    const started = Date.now();
    tick(started);
    setError('');
    setConfirm(false);
    expand(false);
    update({ active: { ...prediction, started }, samples });
  }

  function finish() {
    if (!active) return;
    const actual = Math.floor((Date.now() - active.started) / 1000);
    if (actual < 1) { setError('Check the device clock or wait at least one second.'); return; }
    setError('');
    update({ active: { ...active, actual }, samples });
  }

  function save() {
    if (!active?.actual) return;
    update({ active: null, samples: [{ ...active, actual: active.actual }, ...samples] });
    filterRoute(false);
    expand(true);
  }

  const matching = prediction ? samples.filter(s => s.path.join('\0') === prediction.path.join('\0')) : [];
  const filtered = thisRoute && matching.length > 0;
  const rows = filtered ? matching : samples;
  const stats = timingStats(rows);
  const changed = active && (!prediction || prediction.pace !== active.pace ||
    prediction.path.join('\0') !== active.path.join('\0'));
  const study = dataset === 'gettysburg-osm';
  if (!study && !active && !prediction && !stats) return null;
  return <div className="walk-timer" ref={panel}>
    {active ? <div className="walk-live">
      <div className="walk-row"><strong>{running ? 'Walk in progress' : 'Review walk'}</strong>
        <span>{active.pace} m/min</span></div>
      <p>{active.from} → {active.to}</p>
      <div className="walk-clocks">
        <div>Predicted<b>{clock(active.predicted)}</b></div>
        <div>{running ? 'Elapsed' : 'Actual'}<b role="timer">{clock(active.actual ?? Math.floor((now - active.started) / 1000))}</b></div>
      </div>
      {active.actual !== undefined && <p role="status">{difference(active.actual - active.predicted)} · {Math.round(active.metres)} m planned</p>}
      <p className="note">{running ? 'Finish at the destination entrance. No GPS tracking.' : 'Save only if you followed the planned path without unrelated stops.'}</p>
      {changed && <p className="note note-warn">The planner changed. This timer still uses your starting route and pace.</p>}
      {error && <p role="alert">{error}</p>}
      <div className="walk-row">
        <button className="btn" onClick={running ? finish : save}>{running ? 'Finish walk' : 'Save measurement'}</button>
        <button className="btn btn-quiet" onClick={() => { setError(''); update({ active: null, samples }); }}>Discard</button>
      </div>
    </div> : prediction && <div className="walk-row">
      <button className="btn" onClick={start}>Start walk timer</button>
      <span>Predicted <b>{clock(prediction.predicted)}</b></span>
    </div>}
    {study && <div hidden={!!active}><WalkStudy samples={samples} prediction={prediction} onPick={onPick} /></div>}
    {!ok && <p className="note note-warn" role="alert">Browser storage failed. Export saved measurements before leaving this tab.</p>}
    {stats && <details open={open} onToggle={e => expand(e.currentTarget.open)}>
      <summary>Timing accuracy · {samples.length} {samples.length === 1 ? 'walk' : 'walks'}</summary>
      {matching.length > 0 && matching.length < samples.length &&
        <label className="walk-filter"><input type="checkbox" checked={filtered} onChange={e => filterRoute(e.target.checked)} /> Current path only ({matching.length})</label>}
      <div className="walk-summary">
        <strong>{clock(stats.meanAbsolute)}</strong> average absolute error
        <p>{stats.withinMinute} of {rows.length} within one minute</p>
        <p>Average difference · {difference(Math.round(stats.bias))}</p>
      </div>
      <p className="note">Only timed walks on this map count. Times use minutes and seconds. Export includes start times and route details.</p>
      <div className="walk-row">
        <button className="btn btn-small" onClick={() => download('campusflow-walks.csv', walkCsv(dataset, rows), 'text/csv;charset=utf-8')}>Export CSV</button>
        <button className="btn btn-small btn-quiet" onClick={() => setConfirm(!confirm)}>{confirm ? 'Cancel' : 'Clear all timings'}</button>
      </div>
      {confirm && <button className="btn btn-quiet" onClick={() => { setConfirm(false); update({ active, samples: [] }); }}>Confirm deleting all measurements</button>}
      {rows.map((s) => <div key={s.started} className="walk-sample">
        <strong>{s.from} → {s.to}</strong>
        <div>{new Date(s.started).toLocaleString()}</div>
        <div>Predicted {clock(s.predicted)} · Actual {clock(s.actual)}</div>
        <div className="walk-row"><b>{difference(s.actual - s.predicted)}</b>
          <button className="btn btn-small btn-quiet" onClick={() => { setConfirm(false); update({ active, samples: samples.filter(row => row !== s) }); }}>Remove</button></div>
      </div>)}
    </details>}
  </div>;
}

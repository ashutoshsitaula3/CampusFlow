import { useEffect, useMemo, useState } from 'react';
import type { CostVector } from '../engine/costs';
import type { Network } from '../engine/network';
import { search } from '../engine/search';
import type { Algorithm, TraceEvent } from '../engine/types';
import { fmtMetres, plural } from '../lib/format';
import type { MapOverlay } from '../state/types';
import { Empty } from './Status';

const ALGOS: { id: Algorithm; name: string; blurb: string }[] = [
  { id: 'dijkstra', name: 'Dijkstra', blurb: 'Expands outward from the start in order of distance travelled, so it always finds the shortest route. It has no sense of direction, so it also explores places behind the start.' },
  { id: 'astar', name: 'A*', blurb: 'Dijkstra plus a straight-line estimate of the distance still to go. That estimate pulls the search toward the destination. The answer is the same as long as the estimate never exceeds the real distance, which holds here because no path is shorter than a straight line.' },
  { id: 'bidirectional', name: 'Bidirectional', blurb: 'Runs one search from the start and one from the destination, and stops when they meet. Each search covers a smaller area, so the combined work is usually lower.' },
];

const SPEEDS = [{ label: 'Slow', perSec: 2 }, { label: 'Medium', perSec: 6 }, { label: 'Fast', perSec: 20 }];

interface Props {
  net: Network;
  from: number | null;
  to: number | null;
  cost: CostVector;
  onOverlay: (o: MapOverlay) => void;
  editClosures: boolean;
  setEditClosures: (b: boolean) => void;
}

export function LabPanel({ net, from, to, cost, onOverlay, editClosures, setEditClosures }: Props) {
  const [algo, setAlgo] = useState<Algorithm>('astar');
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);

  const run = useMemo(() => {
    if (from === null || to === null) return null;
    const events: TraceEvent[] = [];
    const result = search(net, from, to, cost, algo, { onEvent: (e) => events.push(e) });
    return { events, result };
  }, [net, from, to, cost, algo]);

  const compare = useMemo(() => {
    if (from === null || to === null) return [];
    return ALGOS.map((a) => ({ ...a, result: search(net, from, to, cost, a.id) }));
  }, [net, from, to, cost]);

  useEffect(() => { setStep(0); setPlaying(false); }, [run]);
  useEffect(() => {
    if (!playing || !run) return;
    const t = window.setInterval(() => setStep((s) => { if (s >= run.events.length) { setPlaying(false); return s; } return s + 1; }), 1000 / SPEEDS[speed].perSec);
    return () => window.clearInterval(t);
  }, [playing, speed, run]);

  const total = run?.events.length ?? 0;
  const trace = useMemo(() => {
    const sF: number[] = [], sB: number[] = [], pF = new Set<number>(), pB = new Set<number>(), dF = new Set<number>(), dB = new Set<number>();
    let current: number | null = null;
    if (run) for (let i = 0; i < step; i++) {
      const e = run.events[i];
      if (e.kind === 'push') (e.side === 'f' ? pF : pB).add(e.node);
      else { (e.side === 'f' ? sF : sB).push(e.node); (e.side === 'f' ? dF : dB).add(e.node); current = e.node; }
    }
    return { settledF: sF, settledB: sB, frontierF: [...pF].filter((n) => !dF.has(n)), frontierB: [...pB].filter((n) => !dB.has(n)), current };
  }, [run, step]);

  useEffect(() => {
    const done = run && step >= total && run.result.found;
    onOverlay({
      routes: done ? [{ nodes: run!.result.nodes, role: 'primary' }] : [],
      markers: [],
      trace: run ? trace : null,
      fitKey: `lab:${net.dataset.id}:${from}:${to}`,
      fitNodes: from !== null && to !== null ? [from, to] : [],
    });
  }, [run, trace, step, total, net, from, to, onOverlay]);

  const label = (n: number) => net.names[n] || 'a junction';
  const last = run && step > 0 ? run.events[step - 1] : null;
  const description = !run ? '' : step === 0
    ? 'Ready. Press Play or step through the search one move at a time.'
    : step >= total
      ? run.result.found ? `Finished. ${plural(run.result.settled, 'place')} settled, route length ${fmtMetres(run.result.cost)}.` : `Finished. No route exists with these settings after settling ${plural(run.result.settled, 'place')}.`
      : `${last!.kind === 'settle' ? 'Settled' : 'Queued'} ${label(last!.node)}, ${fmtMetres(last!.cost)} from the ${last!.side === 'b' ? 'destination' : 'start'}.`;

  const info = ALGOS.find((a) => a.id === algo)!;
  const worst = Math.max(1, ...compare.map((c) => c.result.settled));

  return (
    <div className="stack">
      <section aria-labelledby="lab-h">
        <h2 id="lab-h" className="h2">Watch the search</h2>
        {from === null || to === null ? <Empty title="Choose a start and destination on the Route tab.">The search is replayed between the same two places.</Empty> : (
          <>
            <fieldset className="segmented">
              <legend className="field-label">Algorithm</legend>
              {ALGOS.map((a) => (
                <label key={a.id} className={`seg${algo === a.id ? ' is-on' : ''}`}><input type="radio" name="algo" value={a.id} checked={algo === a.id} onChange={() => setAlgo(a.id)} /><span>{a.name}</span></label>
              ))}
            </fieldset>
            <p className="note">{info.blurb}</p>

            <div className="transport" role="group" aria-label="Playback">
              <button type="button" className="btn btn-small" onClick={() => { if (step >= total) setStep(0); setPlaying((p) => !p); }}>{playing ? 'Pause' : step >= total && total > 0 ? 'Replay' : 'Play'}</button>
              <button type="button" className="btn btn-small" disabled={step <= 0} onClick={() => { setPlaying(false); setStep((s) => Math.max(0, s - 1)); }}>Step back</button>
              <button type="button" className="btn btn-small" disabled={step >= total} onClick={() => { setPlaying(false); setStep((s) => Math.min(total, s + 1)); }}>Step forward</button>
              <button type="button" className="btn btn-small btn-quiet" disabled={step >= total} onClick={() => { setPlaying(false); setStep(total); }}>Show result</button>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="scrub">Step {step} of {total}</label>
              <input id="scrub" className="range" type="range" min={0} max={total} value={step} onChange={(e) => { setPlaying(false); setStep(Number(e.target.value)); }} aria-valuetext={`Step ${step} of ${total}`} />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="speed">Speed</label>
              <select id="speed" className="input" value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>{SPEEDS.map((s, i) => <option key={s.label} value={i}>{s.label}</option>)}</select>
            </div>
            <p className="note" role="status" aria-live="polite">{description}</p>

            <ul className="key" aria-label="Map key for the search">
              <li><span className="swatch swatch-settled" aria-hidden="true" />Settled: shortest distance is final{algo === 'bidirectional' ? ' (from the start)' : ''}</li>
              {algo === 'bidirectional' && <li><span className="swatch swatch-back" aria-hidden="true" />Settled from the destination</li>}
              <li><span className="swatch swatch-frontier" aria-hidden="true" />Queued: reached, not yet final</li>
            </ul>
          </>
        )}
      </section>

      {from !== null && to !== null && (
        <section aria-labelledby="cmp-h">
          <h2 id="cmp-h" className="h2">Same route, three ways</h2>
          <table className="table">
            <caption className="sr-only">Work done by each algorithm for the current route</caption>
            <thead><tr><th scope="col">Algorithm</th><th scope="col" className="num">Settled</th><th scope="col" className="num">Edges checked</th><th scope="col" className="num">Distance</th></tr></thead>
            <tbody>
              {compare.map((c) => (
                <tr key={c.id}>
                  <th scope="row">{c.name}
                    <span className="meter" role="img" aria-label={`${c.result.settled} of ${net.n} places settled`}><span className="meter-fill" style={{ width: `${(c.result.settled / worst) * 100}%` }} /></span>
                  </th>
                  <td className="num">{c.result.settled}</td>
                  <td className="num">{c.result.relaxed}</td>
                  <td className="num">{c.result.found ? fmtMetres(c.result.cost) : 'none'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="note">All three return the same distance. “Settled” counts places whose shortest distance was finalised. This graph has {plural(net.n, 'place')}, so differences are small; on 100,000-node graphs they matter, as the benchmark report in the repository shows.</p>
        </section>
      )}

      <section aria-labelledby="play-h">
        <h2 id="play-h" className="h2">Change the graph</h2>
        <p className="note">Close a path and watch the search take a different way around. The comparison above updates as you edit.</p>
        <button type="button" className="btn btn-small" aria-pressed={editClosures} onClick={() => setEditClosures(!editClosures)}>{editClosures ? 'Done editing' : 'Edit closures on the map'}</button>
      </section>
    </div>
  );
}

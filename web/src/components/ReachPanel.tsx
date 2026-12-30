import { useEffect, useMemo, useState } from 'react';
import { search } from '../engine/search';
import { biggestDetour, compareWalks, reachableLines } from '../engine/reach';
import type { Network } from '../engine/network';
import type { MapOverlay } from '../state/types';
import { buildCost, edgeLabel } from '../engine/routing';

interface Props {
  net: Network;
  origin: number;
  pace: number;
  blocked: Set<number>;
  setBlocked: (edges: Set<number>) => void;
  onOrigin: (i: number) => void;
  onOverlay: (overlay: MapOverlay) => void;
}

export function ReachPanel({ net, origin, pace, blocked, setBlocked, onOrigin, onOverlay }: Props) {
  const [minutes, setMinutes] = useState(5);
  const [speed, setSpeed] = useState(pace);
  const [playing, play] = useState(false);
  const [focus, setFocus] = useState<number | null>(null);
  const budget = minutes * speed;
  const base = useMemo(() => buildCost(net, 'allow', []), [net]);
  const { before, after, costs, places } = useMemo(() => compareWalks(net, origin, base, blocked), [net, origin, base, blocked]);
  const example = useMemo(() => biggestDetour(net, origin, base), [net, origin, base]);
  const buildings = useMemo(() => net.ids.map((_, i) => i).filter(i => net.categories[i] !== 'junction')
    .sort((a, b) => net.names[a].localeCompare(net.names[b])), [net]);
  const count = places.filter(i => after[i] <= budget).length;
  const lost = places.filter(i => before[i] <= budget && after[i] > budget).length;
  const delayed = places.filter(i => after[i] > before[i] + 1e-6).sort((a,b) => (after[b]-before[b]) - (after[a]-before[a]));
  const selected = focus !== origin ? focus : null;
  useEffect(() => {
    if (!playing) return;
    if (minutes >= 15) { play(false); return; }
    const timer = window.setTimeout(() => setMinutes(minutes + 1), 850);
    return () => window.clearTimeout(timer);
  }, [playing, minutes]);

  useEffect(() => {
    const routes: MapOverlay['routes'] = [];
    const fitNodes = selected === null ? buildings : [origin, selected];
    if (selected !== null) {
      if (after[selected] > before[selected] + 1e-6) {
        const original = search(net, origin, selected, base, 'astar');
        routes.push({ nodes: original.nodes, role: 'alt' });
        fitNodes.push(...original.nodes);
      }
      if (Number.isFinite(after[selected])) {
        const trip = search(net, origin, selected, costs, 'astar');
        routes.push({ nodes: trip.nodes, role: 'primary' });
        fitNodes.push(...trip.nodes);
      }
    }
    onOverlay({
      routes, markers: [], trace: null,
      fitKey: 'reach-' + origin + '-' + selected,
      fitNodes,
      reach: { minutes, times: after.map(m => Math.ceil(m / speed)), lines: reachableLines(net, after, costs, budget), inside: new Set(places.filter(i => after[i] <= budget)), selected },
    });
  }, [net, base, before, speed, minutes, after, costs, budget, buildings, places, selected, origin, onOverlay]);

  function showTime(m: number) {
    if (!Number.isFinite(m)) return 'No path';
    const s = Math.ceil(m / speed * 60);
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }
  return <div className="stack reach">
    <section>
      <h2 className="h2">How far can you walk?</h2>
      <label className="field-label" htmlFor="reach-origin">Start from</label>
      <select className="input" id="reach-origin" value={origin} onChange={e => { setFocus(null); onOrigin(Number(e.target.value)); }}>
        {buildings.map(i => <option key={i} value={i}>{net.names[i]}</option>)}
      </select>
      <div className="reach-sign">
        <div className="reach-top"><strong>{minutes} min</strong>
          <button className="btn btn-small" type="button" onClick={() => { if (!playing && minutes >= 15) setMinutes(1); play(!playing); }}>{playing ? 'Pause' : 'Play timeline'}</button>
        </div>
        <input className="range" type="range" aria-label="Walking time in minutes" min="1" max="15" value={minutes} onChange={e => { play(false); setMinutes(+e.target.value); }}/>
        <div className="reach-top"><span>1 min</span><span>{budget} m budget</span><span>15 min</span></div>
      </div>
      <p className="reach-count" role="status">{count} of {places.length} destinations in reach</p>
      <div className="reach-meter" aria-hidden="true">{places.map((i,k) => <i key={i} className={k < count ? 'in' : k < count + lost ? 'lost' : ''}/>)}</div>
      <label className="field-label" htmlFor="reach-speed">Walking pace · {speed} m/min</label>
      <input id="reach-speed" className="range" type="range" min="40" max="130" step="5" value={speed} onChange={e => setSpeed(+e.target.value)}/>
      <p className="note">Highlighted paths show how far you can walk. Numbers show minutes rounded up. Rings mark places within your limit.</p>
    </section>
    <section>
      <h2 className="h2">What if a path closes?</h2>
      <p className="note">Tap paths on the map to close or reopen them here. This simulation starts with all paths open and leaves your planner unchanged.</p>
      <div className="reach-actions">
        {example !== null && <button className="btn" onClick={() => { setFocus(null); setBlocked(new Set([example])); }}>Try biggest detour</button>}
        <button className="btn btn-quiet" disabled={!blocked.size} onClick={() => setBlocked(new Set())}>Reset paths</button>
      </div>
      {blocked.size > 0 && <>
        <p role="status" className="note note-warn">{lost} newly out of reach · {delayed.length} {delayed.length === 1 ? "trip" : "trips"} affected</p>
        {delayed.length > 0 && <button className="reach-row" aria-pressed={selected === delayed[0]} onClick={() => setFocus(selected === delayed[0] ? null : delayed[0])}>
          <span>Largest change<small>{net.names[delayed[0]]}</small></span>
          <b>{showTime(before[delayed[0]])} → {showTime(after[delayed[0]])}</b>
        </button>}
        {[...blocked].map(e => <button className="reach-row" key={e} onClick={() => { const next = new Set(blocked); next.delete(e); setBlocked(next); }}>Reopen {edgeLabel(net,e)} · #{e + 1}</button>)}
      </>}
      <details><summary>How the simulation works</summary><p className="note">Shortest walking distance at a constant pace, including any stairs. No wait times, queues or accessibility checks. Times are estimates. {example !== null && 'Biggest detour tests one path at a time and maximizes total extra walking across all destinations without disconnecting any. Estimated building links are excluded from that test.'}</p></details>
    </section>
    <section>
      <h2 className="h2">Walking times · min:sec</h2>
      <p className="note">Select a destination to compare paths. A dashed route shows the original walk when a closure changes the time. Select again to zoom out.</p>
      {places.map(i => <button key={i} className="reach-row" aria-pressed={selected === i} onClick={() => setFocus(i === selected ? null : i)}>
        <span>{net.names[i]}<small>{after[i] <= budget ? 'In reach' : 'Outside limit'}</small></span>
        <b>{after[i] > before[i] + 1e-6 && <del>{showTime(before[i])} </del>}{showTime(after[i])}</b>
      </button>)}
    </section>
  </div>;
}

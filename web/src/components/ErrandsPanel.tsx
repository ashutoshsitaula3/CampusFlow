import { useEffect, useMemo, useState } from 'react';
import type { CostVector } from '../engine/costs';
import type { Network } from '../engine/network';
import { EXACT_STOP_LIMIT, planStops, search } from '../engine/search';
import { pathSeconds } from '../lib/geometry';
import { fmtMetres, fmtMinutes, plural } from '../lib/format';
import type { MapOverlay, RouteOptions } from '../state/types';
import { Combobox, rank } from './Combobox';
import { Empty } from './Status';
import { useBuildingItems } from './RoutePanel';

export const MAX_STOPS = 20;

interface Props {
  net: Network;
  from: number | null;
  onFrom: (i: number | null) => void;
  cost: CostVector;
  opts: RouteOptions;
  selected: number[];
  setSelected: (s: number[] | ((p: number[]) => number[])) => void;
  onOverlay: (o: MapOverlay) => void;
  favorites: Set<string>;
  onToggleFavorite: (id: string) => void;
}

export function ErrandsPanel({ net, from, onFrom, cost, opts, selected, setSelected, onOverlay, favorites, onToggleFavorite }: Props) {
  const { items, ids } = useBuildingItems(net);
  const [filter, setFilter] = useState('');
  const [returnToStart, setReturnToStart] = useState(false);
  const stops = useMemo(() => selected.filter((s) => s !== from), [selected, from]);

  const result = useMemo(() => {
    if (from === null || stops.length === 0) return null;
    const end = returnToStart ? from : null;
    const tour = planStops(net, from, stops, end, cost);
    if (!tour.found) return { tour, legs: [], naive: Infinity };
    const seq = [from, ...tour.order, ...(end === null ? [] : [end])];
    const legs = seq.slice(1).map((to, i) => ({ from: seq[i], to, route: search(net, seq[i], to, cost, 'astar') }));
    const picked = [from, ...stops, ...(end === null ? [] : [end])];
    let naive = 0;
    for (let i = 1; i < picked.length; i++) naive += search(net, picked[i - 1], picked[i], cost, 'astar').cost;
    return { tour, legs, naive };
  }, [net, from, stops, returnToStart, cost]);

  useEffect(() => {
    if (!result || !result.tour.found) {
      onOverlay({ routes: [], markers: [], trace: null, fitKey: `errands:${from}:none`, fitNodes: from !== null ? [from] : [] });
      return;
    }
    onOverlay({
      routes: result.legs.map((l) => ({ nodes: l.route.nodes, role: 'errand' as const })),
      markers: result.tour.order.map((n, i) => ({ node: n, label: String(i + 1), kind: 'stop' as const })),
      trace: null,
      fitKey: `errands:${from}:${result.tour.order.join(',')}:${returnToStart}`,
      fitNodes: result.legs.flatMap((l) => l.route.nodes),
    });
  }, [result, from, returnToStart, onOverlay]);

  const visible = useMemo(() => items.filter((i) => rank(filter, i) !== null), [items, filter]);
  const toggle = (id: string) => {
    const node = ids.get(id)!;
    setSelected((prev) => (prev.includes(node) ? prev.filter((n) => n !== node) : prev.length >= MAX_STOPS ? prev : [...prev, node]));
  };
  const saved = result && result.tour.found && Number.isFinite(result.naive) ? result.naive - result.tour.cost : 0;
  const totalSeconds = result ? result.legs.reduce((s, l) => s + pathSeconds(net, l.route.nodes, opts.paceMpm / 60), 0) : 0;

  return (
    <div className="stack">
      <section aria-labelledby="err-h">
        <h2 id="err-h" className="h2">Errands in the best order</h2>
        <p className="note">Pick the buildings you need to visit. CampusFlow finds the order with the shortest total walk.</p>
        <Combobox label="Start from" marker="from" items={items} value={from !== null ? net.ids[from] : null} onChange={(id) => onFrom(id ? ids.get(id) ?? null : null)} placeholder="Choose a building" favorites={favorites} onToggleFavorite={onToggleFavorite} />
        <label className="check"><input type="checkbox" checked={returnToStart} onChange={(e) => setReturnToStart(e.target.checked)} /><span>Finish back at the start</span></label>
      </section>

      <section aria-labelledby="stops-h">
        <h2 id="stops-h" className="h2">Stops ({selected.length} of {MAX_STOPS})</h2>
        <div className="field">
          <label className="field-label" htmlFor="stop-filter">Filter buildings</label>
          <input id="stop-filter" className="input" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Type to narrow the list" autoComplete="off" />
        </div>
        <ul className="checklist" aria-label="Buildings to visit">
          {visible.length === 0 && <li className="note">No building matches “{filter}”.</li>}
          {visible.map((i) => {
            const node = ids.get(i.id)!, isStart = node === from;
            return (
              <li key={i.id}>
                <label className="check">
                  <input type="checkbox" checked={selected.includes(node)} disabled={isStart || (!selected.includes(node) && selected.length >= MAX_STOPS)} onChange={() => toggle(i.id)} />
                  <span>{i.label}{isStart ? ' (start)' : ''}</span>
                </label>
              </li>
            );
          })}
        </ul>
        {selected.length > 0 && <button type="button" className="btn btn-small btn-quiet" onClick={() => setSelected([])}>Clear all stops</button>}
      </section>

      <section aria-labelledby="plan-h" aria-live="polite">
        <h2 id="plan-h" className="h2">Best order</h2>
        {from === null ? <Empty title="Choose a start first." />
          : stops.length === 0 ? <Empty title="Tick at least one stop." />
          : !result?.tour.found ? <Empty title="Some stops cannot be reached with these settings.">Allow stairs or reopen closed paths on the Route tab, then try again.</Empty>
          : (
            <>
              <ol className="legs">
                {result.legs.map((l, i) => (
                  <li key={`${l.from}-${l.to}-${i}`} className="leg">
                    <span className="leg-n" aria-hidden="true">{i + 1}</span>
                    <span className="leg-main">{net.names[l.to]}{returnToStart && i === result.legs.length - 1 ? ' (back at start)' : ''}</span>
                    <span className="leg-meta">{fmtMetres(l.route.cost)}</span>
                  </li>
                ))}
              </ol>
              <dl className="facts">
                <div><dt>Total walk</dt><dd>{fmtMetres(result.tour.cost)}, about {fmtMinutes(totalSeconds / 60)}</dd></div>
                {saved > 0.5 && <div><dt>Saved versus the order you ticked</dt><dd>{fmtMetres(saved)} ({Math.round((saved / result.naive) * 100)}%)</dd></div>}
                <div><dt>Method</dt><dd>{result.tour.exact ? `Exact: every order was considered (${plural(stops.length, 'stop')}).` : `Heuristic: more than ${EXACT_STOP_LIMIT} stops, so the order is good but not guaranteed shortest.`}</dd></div>
              </dl>
            </>
          )}
      </section>
    </div>
  );
}

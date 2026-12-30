import { useEffect, useMemo, useState } from 'react';
import { kShortest } from '../engine/search';
import type { CostVector } from '../engine/costs';
import type { Network } from '../engine/network';
import { CAMPUS_ALIASES } from '../engine/aliases';
import { buildAliasTable } from '../engine/schedule';
import { edgeLabel, STAIR_AVOID_PENALTY } from '../engine/routing';
import { initialHeading, pathSeconds, routeStats } from '../lib/geometry';
import { fmtDelta, fmtMetres, fmtMinutes, fmtPercent, plural } from '../lib/format';
import type { Closure, MapOverlay, RouteOptions, SavedRoute, StairsMode, WalkLogEntry } from '../state/types';
import { Combobox, type ComboItem } from './Combobox';
import { WalkTimer } from './WalkTimer';
import { DestinationSign } from './Sign';
import { Empty } from './Status';

export interface LocateControl { supported: boolean; busy: boolean; error: string | null; run: () => void }

interface Props {
  net: Network;
  from: number | null;
  to: number | null;
  onExplore: () => void;
  onFrom: (i: number | null) => void;
  onTo: (i: number | null) => void;
  opts: RouteOptions;
  setOpts: (o: RouteOptions) => void;
  cost: CostVector;
  closures: Closure[];
  closedEdges: Set<number>;
  onReopen: (key: string) => void;
  onReopenAll: () => void;
  editClosures: boolean;
  setEditClosures: (b: boolean) => void;
  closeUntilToday: boolean;
  setCloseUntilToday: (b: boolean) => void;
  edgeIndex: Map<string, number>;
  favorites: Set<string>;
  onToggleFavorite: (id: string) => void;
  saved: SavedRoute[];
  onSave: () => void;
  onLoadSaved: (r: SavedRoute) => void;
  onRemoveSaved: (id: string) => void;
  history: WalkLogEntry[];
  onLogWalk: (e: Omit<WalkLogEntry, 'id' | 'at'>) => void;
  onClearHistory: () => void;
  onOverlay: (o: MapOverlay) => void;
  announce: (msg: string) => void;
  locate: LocateControl | null;
}

const SOURCE_WORDS: Record<string, string> = { simulated: 'simulated', osm: 'from OpenStreetMap', derived: 'modelled connectors', surveyed: 'surveyed' };

export function useBuildingItems(net: Network): { items: ComboItem[]; ids: Map<string, number> } {
  return useMemo(() => {
    const aliases = buildAliasTable(net, CAMPUS_ALIASES);
    const kw = new Map<string, string[]>();
    for (const [alias, id] of aliases) kw.set(id, [...(kw.get(id) ?? []), alias]);
    const items: ComboItem[] = [];
    const ids = new Map<string, number>();
    for (let i = 0; i < net.n; i++) {
      if (net.categories[i] === 'junction') continue;
      items.push({ id: net.ids[i], label: net.names[i], keywords: (kw.get(net.ids[i]) ?? []).join(' ') });
      ids.set(net.ids[i], i);
    }
    items.sort((a, b) => a.label.localeCompare(b.label));
    return { items, ids };
  }, [net]);
}

export function RoutePanel(p: Props) {
  const { net, from, to, opts, cost } = p;
  const { items, ids } = useBuildingItems(net);
  const [choice, setChoice] = useState(0);

  const routes = useMemo(() => (from === null || to === null ? [] : kShortest(net, from, to, 3, cost)), [net, from, to, cost]);
  useEffect(() => { setChoice(0); }, [from, to, cost]);
  const current = routes[Math.min(choice, routes.length - 1)] ?? null;
  const mps = opts.paceMpm / 60;

  const stats = useMemo(() => (current ? routeStats(net, current.nodes) : null), [net, current]);
  const seconds = current ? pathSeconds(net, current.nodes, mps) : 0;
  const heading = current ? initialHeading(net, current.nodes) : 0;

  const { onOverlay, announce } = p;
  useEffect(() => {
    onOverlay({
      routes: routes.map((r, i) => ({ nodes: r.nodes, role: i === choice ? 'primary' : 'alt' })),
      markers: [],
      trace: null,
      fitKey: `route:${net.dataset.id}:${from}:${to}`,
      fitNodes: current ? current.nodes : [from, to].filter((x): x is number => x !== null),
    });
  }, [routes, choice, from, to, net, current, onOverlay]);

  useEffect(() => {
    if (!current || to === null) return;
    announce(`Route to ${net.names[to]}: ${Math.round(current.cost)} metres of path, about ${fmtMinutes(seconds / 60)}.`);
    // announce only when the chosen route or pace changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.cost, current?.nodes.join(','), opts.paceMpm]);

  const setStairs = (s: StairsMode) => p.setOpts({ ...opts, stairs: s });
  const fromId = from !== null ? net.ids[from] : null, toId = to !== null ? net.ids[to] : null;
  const alreadySaved = p.saved.some((r) => r.from === fromId && r.to === toId && r.stairs === opts.stairs && r.paceMpm === opts.paceMpm);
  const mph = ((opts.paceMpm * 60) / 1609.344).toFixed(1);

  const closureRows = p.closures
    .map((c) => ({ c, e: p.edgeIndex.get(c.key) }))
    .filter((x): x is { c: Closure; e: number } => x.e !== undefined && p.closedEdges.has(x.e));

  const topDestinations = useMemo(() => {
    const count = new Map<string, number>();
    for (const w of p.history) count.set(w.to, (count.get(w.to) ?? 0) + 1);
    return [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
  }, [p.history]);
  const totals = useMemo(() => ({ metres: p.history.reduce((s, w) => s + w.metres, 0), seconds: p.history.reduce((s, w) => s + w.seconds, 0) }), [p.history]);
  const nameOf = (id: string) => { const i = net.index.get(id); return i === undefined ? id : net.names[i]; };

  return (
    <div className="stack">
      <section aria-labelledby="where-h">
        <h2 id="where-h" className="h2">Where to</h2>
        <div className="route-fields">
          <Combobox
            label="From"
            marker="from"
            items={items}
            value={fromId}
            onChange={(id) => p.onFrom(id ? ids.get(id) ?? null : null)}
            placeholder="Choose a building"
            favorites={p.favorites}
            onToggleFavorite={p.onToggleFavorite}
            trailing={p.locate?.supported ? (
              <button type="button" className="icon-btn" aria-label="Use my location as the start" disabled={p.locate.busy} onClick={p.locate.run}>
                <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><circle cx="10" cy="10" r="3.2" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M10 1.5v3.3M10 15.2v3.3M1.5 10h3.3M15.2 10h3.3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /><circle cx="10" cy="10" r="6.6" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
              </button>
            ) : undefined}
          />
          <button type="button" className="swap" aria-label="Swap start and destination" onClick={() => { const f = from; p.onFrom(to); p.onTo(f); }}>
            <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M6 3v13M6 16l-3-3M6 16l3-3M14 17V4M14 4l-3 3M14 4l3 3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
          <Combobox label="To" marker="to" items={items} value={toId} onChange={(id) => p.onTo(id ? ids.get(id) ?? null : null)} placeholder="Choose a building" favorites={p.favorites} onToggleFavorite={p.onToggleFavorite} />
        </div>
        {net.dataset.metric === 'geo' && <WalkTimer dataset={net.dataset.id}
          onPick={(a, b, pace) => {
            const start = net.index.get(a), end = net.index.get(b);
            if (start === undefined || end === undefined) return;
            setChoice(0);
            p.onFrom(start);
            p.onTo(end);
            p.setOpts({ ...opts, paceMpm: pace });
          }}
          prediction={from !== null && to !== null && current && stats && seconds > 0 ? {
            from: net.names[from], to: net.names[to], path: current.nodes.map(i => net.ids[i]),
            pace: opts.paceMpm, metres: stats.metres, predicted: Math.max(1, Math.round(seconds)),
          } : null} />}
        {p.locate?.error && <p className="note note-warn" role="status">{p.locate.error}</p>}
      </section>

      <section aria-label="Route result" className="result">
        {from === null || to === null ? (
          <Empty title="Pick a start and a destination.">Type part of a building name, or click a building on the map and choose what to do with it.</Empty>
        ) : !current || !stats ? (
          <div className="empty" role="status">
            <p className="empty-title">No walkable route with these settings.</p>
            <div className="empty-body">
              {opts.stairs === 'never' && <button type="button" className="btn btn-small" onClick={() => setStairs('avoid')}>Allow stairs if needed</button>}
              {p.closedEdges.size > 0 && <button type="button" className="btn btn-small" onClick={p.onReopenAll}>Reopen all closed paths</button>}
              {opts.stairs !== 'never' && p.closedEdges.size === 0 && <p>These two places are not connected in this dataset.</p>}
            </div>
          </div>
        ) : (
          <>
            <DestinationSign destination={net.names[to]} metres={stats.metres} seconds={seconds} heading={heading} />
            <div className="databar" role="img" aria-label={`Data behind this route: ${Object.entries(stats.bySource).map(([k, v]) => `${fmtPercent(v / stats.metres)} ${SOURCE_WORDS[k] ?? k}`).join(', ')}. ${fmtPercent(stats.verifiedFraction)} surveyed.`}>
              {Object.entries(stats.bySource).map(([k, v]) => <span key={k} className={`databar-seg src-${k}`} style={{ flexGrow: v }} />)}
            </div>
            <p className="note">
              {Object.entries(stats.bySource).map(([k, v]) => `${fmtPercent(v / stats.metres)} ${SOURCE_WORDS[k] ?? k}`).join(', ')}.
              {' '}{stats.verifiedFraction === 0 ? 'None of this route is surveyed, so treat the distance as an estimate.' : `${fmtPercent(stats.verifiedFraction)} is surveyed.`}
            </p>
            {net.dataset.provenance === 'osm-import' && <p className="note note-warn">Stairs and accessible entrances may be missing from this map. A step-free route cannot be guaranteed.</p>}
            <button type="button" className="reach-link" onClick={p.onExplore}>Explore a 5-minute walk from here →</button>
            {stats.stairSegments > 0 && <p className="note note-warn">This route uses {plural(stats.stairSegments, 'set')} of stairs ({fmtMetres(stats.stairsMetres)}).</p>}
            {routes.length > 1 && (
              <fieldset className="options">
                <legend className="h3">Route options</legend>
                {routes.map((r, i) => {
                  const st = routeStats(net, r.nodes);
                  const id = `opt-${i}`;
                  return (
                    <label key={r.nodes.join('.')} className="option-row" htmlFor={id}>
                      <input id={id} type="radio" name="route-choice" checked={i === Math.min(choice, routes.length - 1)} onChange={() => setChoice(i)} />
                      <span className="option-main">{i === 0 ? 'Best route' : `Alternative ${i}`}</span>
                      <span className="option-meta">{fmtMetres(st.metres)}, {fmtMinutes(pathSeconds(net, r.nodes, mps) / 60)}{i > 0 ? `, ${fmtDelta(st.metres - routeStats(net, routes[0].nodes).metres)}` : ''}{st.stairSegments > 0 ? `, ${plural(st.stairSegments, 'stair set')}` : ''}</span>
                    </label>
                  );
                })}
              </fieldset>
            )}
            <div className="actions">
              <button type="button" className="btn" onClick={p.onSave} disabled={alreadySaved}>{alreadySaved ? 'Route saved' : 'Save route'}</button>
              <button type="button" className="btn btn-quiet" onClick={() => p.onLogWalk({ from: net.ids[from], to: net.ids[to], metres: stats.metres, seconds })}>Log this walk</button>
            </div>
          </>
        )}
      </section>

      <section aria-labelledby="opts-h">
        <h2 id="opts-h" className="h2">Settings</h2>
        <div className="field">
          <label className="field-label" htmlFor="pace">Walking pace: {opts.paceMpm} m/min ({mph} mph)</label>
          <input id="pace" className="range" type="range" min={40} max={130} step={5} value={opts.paceMpm} aria-valuetext={`${opts.paceMpm} metres per minute, ${mph} miles per hour`} onChange={(e) => p.setOpts({ ...opts, paceMpm: Number(e.target.value) })} />
        </div>
        <fieldset className="segmented" aria-describedby="stairs-help">
          <legend className="field-label">Stairs</legend>
          {([['allow', 'Allow'], ['avoid', 'Avoid'], ['never', 'Never']] as const).map(([v, label]) => (
            <label key={v} className={`seg${opts.stairs === v ? ' is-on' : ''}`}>
              <input type="radio" name="stairs" value={v} checked={opts.stairs === v} onChange={() => setStairs(v)} />
              <span>{label}</span>
            </label>
          ))}
        </fieldset>
        <p id="stairs-help" className="note">
          {opts.stairs === 'allow' && 'Shortest route, stairs included.'}
          {opts.stairs === 'avoid' && `Stairs count as ${1 + STAIR_AVOID_PENALTY} times their length, so they are used only when the detour is much longer.`}
          {opts.stairs === 'never' && 'Exclude mapped stairs. If none exists you will see a message instead of a route. Stair data comes from the dataset; it is not a verified accessibility survey.'}
        </p>

        <h3 className="h3">Closed paths</h3>
        <div className="row">
          <button type="button" className="btn btn-small" aria-pressed={p.editClosures} onClick={() => p.setEditClosures(!p.editClosures)}>{p.editClosures ? 'Done editing' : 'Edit closures on the map'}</button>
          <label className="check"><input type="checkbox" checked={p.closeUntilToday} onChange={(e) => p.setCloseUntilToday(e.target.checked)} /><span>Reopen at midnight</span></label>
        </div>
        {closureRows.length === 0 ? <p className="note">No paths are closed.</p> : (
          <ul className="list">
            {closureRows.map(({ c, e }) => (
              <li key={c.key} className="list-row">
                <span>{edgeLabel(net, e)}{c.until !== null ? ', until midnight' : ''}</span>
                <button type="button" className="btn btn-small btn-quiet" aria-label={`Reopen ${edgeLabel(net, e)}`} onClick={() => p.onReopen(c.key)}>Reopen</button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="saved-h">
        <h2 id="saved-h" className="h2">Saved routes</h2>
        {p.saved.length === 0 ? <p className="note">Saved routes appear here. They stay in this browser.</p> : (
          <ul className="list">
            {p.saved.map((r) => (
              <li key={r.id} className="list-row">
                <span>{nameOf(r.from)} to {nameOf(r.to)}</span>
                <span className="row-actions">
                  <button type="button" className="btn btn-small" aria-label={`Open ${nameOf(r.from)} to ${nameOf(r.to)}`} onClick={() => p.onLoadSaved(r)}>Open</button>
                  <button type="button" className="btn btn-small btn-quiet" aria-label={`Delete ${nameOf(r.from)} to ${nameOf(r.to)}`} onClick={() => p.onRemoveSaved(r.id)}>Delete</button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <details className="disclosure">
        <summary className="h3">Walk log</summary>
        {p.history.length === 0 ? <p className="note">“Log this walk” records planned distances and times only. Use the walk timer on a geographic map to measure actual trips.</p> : (
          <>
            <dl className="facts">
              <div><dt>Walks logged</dt><dd>{p.history.length}</dd></div>
              <div><dt>Planned distance</dt><dd>{fmtMetres(totals.metres)}</dd></div>
              <div><dt>Planned walking time</dt><dd>{fmtMinutes(totals.seconds / 60)}</dd></div>
              {topDestinations.length > 0 && <div><dt>Most frequent destinations</dt><dd>{topDestinations.map(([id, n]) => `${nameOf(id)} (${n})`).join(', ')}</dd></div>}
            </dl>
            <button type="button" className="btn btn-small btn-quiet" onClick={p.onClearHistory}>Clear walk log</button>
          </>
        )}
      </details>
    </div>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Network } from '../engine/network';
import { activeClosedEdges, buildCost, edgeIndexByKey, edgeKey, edgeLabel, endOfToday } from '../engine/routing';
import type { Dataset } from '../engine/types';
import { useNow, useStableSet } from '../lib/hooks';
import { nearestBuilding } from '../lib/geometry';
import { uid } from '../lib/id';
import { isStringArray, usePersisted } from '../lib/storage';
import {
  DEFAULT_PACE_MPM, DEFAULT_SCHEDULE_SETTINGS, emptyOverlay, isClassEventArray, isClosureArray, isNullableString, isRouteOptions, isSavedRoutes,
  isScheduleSettings, isWalkLog, type ClassEvent, type Closure, type MapOverlay, type RouteOptions, type SavedRoute, type ScheduleSettings, type Tab, type WalkLogEntry,
} from '../state/types';
import type { DatasetEntry } from '../state/useDatasets';
import { DataPanel } from './DataPanel';
import { ErrandsPanel, MAX_STOPS } from './ErrandsPanel';
import { LabPanel } from './LabPanel';
import { MapView, type MapAction } from './MapView';
import { ReachPanel } from './ReachPanel';
import { MeetPanel, type MeetingSettings } from './MeetPanel';
import { startingGroup } from '../engine/meet';
import { RoutePanel, type LocateControl } from './RoutePanel';
import { SchedulePanel } from './SchedulePanel';
import { ErrorBoundary } from './Status';
import { TabBar, TabPanel } from './Tabs';

/** A starting route for first-time visitors of a bundled dataset, so the map opens on something real to look at. */
const EXAMPLE_ROUTES: Record<string, [string, string]> = { 'gettysburg-osm': ['college-union-building', 'pennsylvania-hall'], 'gettysburg-schematic': ['cub', 'penn'] };

const MAX_SAVED = 50;
const MAX_HISTORY = 500;
const GPS_RADIUS_M = 400;

interface Props {
  net: Network;
  entries: DatasetEntry[];
  currentId: string;
  onSelectDataset: (id: string) => void;
  onImport: (ds: Dataset) => void;
  /** Screen-reader announcement. */
  announce: (msg: string) => void;
  /** Visible message that is also announced. */
  toast: (msg: string) => void;
}

export function Planner({ net, entries, currentId, onSelectDataset, onImport, announce, toast }: Props) {
  const dsId = net.dataset.id;
  const key = (name: string) => `campusflow.v2.${name}.${dsId}`;
  const example = EXAMPLE_ROUTES[dsId]?.every((id) => net.index.has(id)) ? EXAMPLE_ROUTES[dsId] : null;

  const [tab, setTab] = useState<Tab>(() => {
    const view = new URLSearchParams(window.location.search).get('view');
    return view === 'reach' || view === 'meet' ? view : 'route';
  });
  const [meeting, setMeeting] = useState<MeetingSettings>({ goal: 'longest', time: '12:00', skipSteps: false });
  const [group, setGroup] = useState(() => startingGroup(net));
  const [pin, setPin] = useState<number | null>(null);
  const [fromId, setFromId] = usePersisted<string | null>(key('from'), example?.[0] ?? null, isNullableString);
  const [toId, setToId] = usePersisted<string | null>(key('to'), example?.[1] ?? null, isNullableString);
  const [opts, setOpts] = usePersisted<RouteOptions>('campusflow.v2.opts', { paceMpm: DEFAULT_PACE_MPM, stairs: 'allow' }, isRouteOptions);
  const [closures, setClosures] = usePersisted<Closure[]>(key('closures'), [], isClosureArray);
  const [favoriteList, setFavoriteList] = usePersisted<string[]>(key('favorites'), [], isStringArray);
  const [saved, setSaved] = usePersisted<SavedRoute[]>(key('saved'), [], isSavedRoutes);
  const [history, setHistory] = usePersisted<WalkLogEntry[]>(key('history'), [], isWalkLog);
  const [events, setEvents] = usePersisted<ClassEvent[]>(key('events'), [], isClassEventArray);
  const [settings, setSettings] = usePersisted<ScheduleSettings>(key('schedule'), DEFAULT_SCHEDULE_SETTINGS, isScheduleSettings);

  const [stops, setStops] = useState<number[]>([]);
  const [scenario, setScenario] = useState(new Set<number>());
  const [start, setStart] = useState<number | null>(null);
  const from = fromId !== null ? net.index.get(fromId) ?? null : null;
  const origin = start ?? from ?? net.categories.findIndex(c => c !== 'junction');
  const exploring = tab === 'reach' && origin >= 0;
  const [overlay, setOverlay] = useState<MapOverlay>(emptyOverlay);
  const [editClosures, setEditClosures] = useState(false);
  const [closeUntilToday, setCloseUntilToday] = useState(false);
  const [userNode, setUserNode] = useState<number | null>(null);
  const [gps, setGps] = useState({ busy: false, error: null as string | null });
  const scroller = useRef<HTMLDivElement>(null);

  const to = toId !== null ? net.index.get(toId) ?? null : null;
  const favorites = useMemo(() => new Set(favoriteList), [favoriteList]);

  // ---- closures and routing cost
  const now = useNow();
  const edgeIndex = useMemo(() => edgeIndexByKey(net), [net]);
  const closedEdges = useStableSet(useMemo(() => activeClosedEdges(edgeIndex, closures, now), [edgeIndex, closures, now]));
  useEffect(() => { setClosures((prev) => { const live = prev.filter((c) => c.until === null || c.until > Date.now()); return live.length === prev.length ? prev : live; }); }, [now, setClosures]);
  const cost = useMemo(() => buildCost(net, opts.stairs, closedEdges), [net, opts.stairs, closedEdges]);

  useEffect(() => { if (tab !== 'route' && tab !== 'lab') setEditClosures(false); }, [tab]);
  useEffect(() => { if (tab === 'data' || (tab === 'reach' && !exploring)) setOverlay(emptyOverlay); }, [tab, exploring]);
  useEffect(() => { scroller.current?.scrollTo?.({ top: 0 }); }, [tab]);

  const setFrom = useCallback((i: number | null) => { setFromId(i === null ? null : net.ids[i]); setUserNode(null); }, [net, setFromId]);
  const setTo = useCallback((i: number | null) => setToId(i === null ? null : net.ids[i]), [net, setToId]);

  const toggleFavorite = useCallback((id: string) => setFavoriteList((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id])), [setFavoriteList]);

  const toggleClosure = useCallback((edge: number) => {
    const k = edgeKey(net, edge);
    const open = closedEdges.has(edge);
    setClosures((prev) => (open ? prev.filter((c) => c.key !== k) : [...prev.filter((c) => c.key !== k), { key: k, until: closeUntilToday ? endOfToday(Date.now()) : null }]));
    announce(`${edgeLabel(net, edge)} ${open ? 'reopened' : 'closed'}.`);
  }, [net, closedEdges, closeUntilToday, setClosures, announce]);

  const toggleStop = useCallback((n: number) => {
    setStops((prev) => (prev.includes(n) ? prev.filter((x) => x !== n) : prev.length >= MAX_STOPS ? prev : [...prev, n]));
  }, []);

  // ---- optional GPS: only on a geographic dataset, only on request, never sent anywhere
  const run = useCallback(() => {
    setGps({ busy: true, error: null });
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const hit = nearestBuilding(net, pos.coords.latitude, pos.coords.longitude, GPS_RADIUS_M);
        if (hit) {
          setFromId(net.ids[hit.node]);
          setUserNode(hit.node);
          setGps({ busy: false, error: null });
          toast(`Start set to ${net.names[hit.node]}, about ${Math.round(hit.metres)} m from you.`);
        } else setGps({ busy: false, error: `You are more than ${GPS_RADIUS_M} m from any building on this map, so your location was not used.` });
      },
      (err) => setGps({ busy: false, error: err.code === 1 ? 'Location permission is off. Choose your starting building by name instead.' : err.code === 3 ? 'Finding your location took too long. Try again or choose a building by name.' : 'Your location could not be determined. Choose a building by name instead.' }),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 },
    );
  }, [net, setFromId, toast]);
  const locate: LocateControl | null = net.dataset.metric === 'geo' && typeof navigator !== 'undefined' && 'geolocation' in navigator ? { supported: true, busy: gps.busy, error: gps.error, run } : null;

  // ---- map actions depend on the section in use
  const actions: MapAction[] = useMemo(() => {
    const say = (n: number, what: string) => announce(`${what} ${net.names[n]}.`);
    if (tab === 'meet') return [
      {label: 'Meet here', run: (n) => {setPin(n); say(n, 'Meeting at');}},
      ...group.map((_,i) => ({label:'Start walker '+(i+1)+' here', run:(n:number)=>setGroup(prev=>prev.map((w,k)=>k===i?{...w,start:n}:w))})),
    ];
    if (tab === 'reach') return [{ label: 'Explore from here', run: (n) => { setStart(n); say(n, 'Exploring from'); } }];
    if (tab === 'errands') {
      return [
        { label: 'Start here', run: (n) => { setFrom(n); say(n, 'Start set to'); } },
        { label: (n) => (stops.includes(n) ? 'Remove stop' : 'Add stop'), run: (n) => { if (n !== from) { toggleStop(n); say(n, stops.includes(n) ? 'Removed stop' : 'Added stop'); } } },
      ];
    }
    if (tab === 'schedule') {
      return [{ label: 'Start my day here', run: (n) => { setSettings({ ...settings, originId: net.ids[n] }); say(n, 'Each day now starts at'); } }];
    }
    const back = tab === 'data' ? () => setTab('route') : () => undefined;
    return [
      { label: 'Start here', run: (n) => { setFrom(n); say(n, 'Start set to'); back(); } },
      { label: 'Go here', run: (n) => { setTo(n); say(n, 'Destination set to'); back(); } },
    ];
  }, [tab, net, group, stops, from, settings, setFrom, setTo, setSettings, toggleStop, announce]);

  return (
    <main className="layout">
      <section className="panel-pane" id="planner" aria-label="Planner" tabIndex={-1}>
        <TabBar tab={tab} onChange={setTab} />
        <div className="panel-scroll" ref={scroller}>
          <ErrorBoundary key={tab}>
            <TabPanel tab="route" active={tab}>
              <RoutePanel
                net={net} from={from} to={to} onFrom={setFrom} onTo={setTo} opts={opts} setOpts={setOpts} cost={cost}
                closures={closures} closedEdges={closedEdges}
                onReopen={(k) => setClosures((prev) => prev.filter((c) => c.key !== k))}
                onReopenAll={() => { setClosures([]); announce('All paths reopened.'); }}
                editClosures={editClosures} setEditClosures={setEditClosures} closeUntilToday={closeUntilToday} setCloseUntilToday={setCloseUntilToday}
                edgeIndex={edgeIndex} favorites={favorites} onToggleFavorite={toggleFavorite}
                saved={saved}
                onSave={() => {
                  if (from === null || to === null) return;
                  setSaved((prev) => [...prev, { id: uid(), from: net.ids[from], to: net.ids[to], stairs: opts.stairs, paceMpm: opts.paceMpm }].slice(-MAX_SAVED));
                  toast('Route saved.');
                }}
                onLoadSaved={(r) => {
                  if (!net.index.has(r.from) || !net.index.has(r.to)) { toast('That route uses a building that is not in this map.'); return; }
                  setFromId(r.from); setToId(r.to); setUserNode(null); setOpts({ paceMpm: r.paceMpm, stairs: r.stairs });
                  announce('Saved route opened.');
                }}
                onRemoveSaved={(id) => { setSaved((prev) => prev.filter((r) => r.id !== id)); announce('Saved route deleted.'); }}
                history={history}
                onLogWalk={(e) => { setHistory((prev) => [...prev, { id: uid(), at: Date.now(), ...e }].slice(-MAX_HISTORY)); toast('Walk logged.'); }}
                onClearHistory={() => { setHistory([]); toast('Walk log cleared.'); }}
                onExplore={() => { setStart(from); setScenario(new Set()); setTab('reach'); }}
                onOverlay={setOverlay} announce={announce} locate={locate}
              />
            </TabPanel>
            <TabPanel tab="reach" active={tab}>
              {exploring ? <ReachPanel net={net} origin={origin} onOrigin={setStart} pace={opts.paceMpm} blocked={scenario} setBlocked={setScenario} onOverlay={setOverlay} />
                : <p>No named buildings on this map. Choose another dataset under Data.</p>}
            </TabPanel>
            <TabPanel tab="meet" active={tab}>
              <MeetPanel settings={meeting} update={setMeeting} net={net} group={group} change={setGroup} closed={closedEdges} pin={pin} pick={setPin} onOverlay={setOverlay} />
            </TabPanel>
            <TabPanel tab="errands" active={tab}>
              <ErrandsPanel net={net} from={from} onFrom={setFrom} cost={cost} opts={opts} selected={stops} setSelected={setStops} onOverlay={setOverlay} favorites={favorites} onToggleFavorite={toggleFavorite} />
            </TabPanel>
            <TabPanel tab="schedule" active={tab}>
              <SchedulePanel net={net} events={events} setEvents={setEvents} settings={settings} setSettings={setSettings} opts={opts} closedEdges={closedEdges} onOverlay={setOverlay} announce={announce} />
            </TabPanel>
            <TabPanel tab="lab" active={tab}>
              <LabPanel net={net} from={from} to={to} cost={cost} onOverlay={setOverlay} editClosures={editClosures} setEditClosures={setEditClosures} />
            </TabPanel>
            <TabPanel tab="data" active={tab}>
              <DataPanel net={net} entries={entries} currentId={currentId} onSelect={onSelectDataset} onImport={onImport} />
            </TabPanel>
          </ErrorBoundary>
        </div>
      </section>

      <section className="map-pane" aria-label="Map">
        <MapView key={exploring ? 'scenario' : 'planner'} net={net}
          from={exploring ? origin : tab === 'schedule' || tab === 'meet' ? null : from}
          to={exploring ? overlay.reach?.selected ?? null : tab === 'errands' || tab === 'schedule' || tab === 'meet' ? null : to}
          overlay={overlay} closed={exploring ? scenario : closedEdges} editClosures={exploring || editClosures}
          onToggleClosure={exploring ? (edge) => setScenario(prev => {
            const next = new Set(prev);
            if (next.has(edge)) next.delete(edge); else next.add(edge);
            return next;
          }) : toggleClosure}
          actions={actions} userNode={exploring ? null : userNode} />
        {net.dataset.attribution && <p className="attribution">{net.dataset.provenance === 'osm-import' ? <a style={{ color: 'inherit' }} href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">{net.dataset.attribution}</a> : net.dataset.attribution}</p>}
      </section>
    </main>
  );
}

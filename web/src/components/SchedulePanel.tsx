import { useEffect, useMemo, useRef, useState } from 'react';
import type { Network } from '../engine/network';
import { CAMPUS_ALIASES } from '../engine/aliases';
import { buildAliasTable, DAYS, FULL_DAYS, detectConflicts, formatClock, parseClock, parseIcs, planDay, summarize, type ClassEvent, type Leg } from '../engine/schedule';
import { fmtMetres, fmtMinutes, plural } from '../lib/format';
import { uid } from '../lib/id';
import { upcomingReminders } from '../lib/reminders';
import type { MapOverlay, RouteOptions, ScheduleSettings } from '../state/types';
import { Combobox } from './Combobox';
import { Empty } from './Status';
import { useBuildingItems } from './RoutePanel';

interface Props {
  net: Network;
  events: ClassEvent[];
  setEvents: (e: ClassEvent[] | ((p: ClassEvent[]) => ClassEvent[])) => void;
  settings: ScheduleSettings;
  setSettings: (s: ScheduleSettings) => void;
  opts: RouteOptions;
  closedEdges: Set<number>;
  onOverlay: (o: MapOverlay) => void;
  announce: (m: string) => void;
}

const todayIndex = () => (new Date().getDay() + 6) % 7;
const MAX_EVENTS = 300;

export function describeLeg(leg: Leg, buffer: number, name: (id: string | null) => string): { tone: 'ok' | 'warn' | 'bad' | 'info'; text: string } {
  const walk = fmtMinutes(leg.walkMinutes);
  switch (leg.status) {
    case 'same-building': return { tone: 'info', text: 'Same building as the previous class. No walk needed.' };
    case 'unknown-location': return { tone: 'info', text: 'Choose a building for this class to check the walk.' };
    case 'unreachable': return { tone: 'bad', text: `No walkable route from ${name(leg.from?.buildingId ?? null)} with the current settings.` };
    case 'insufficient': {
      const gap = leg.gapMinutes ?? 0;
      // Arrival is previous end + walk; lateness is measured against the class start (the buffer is not counted as lateness).
      const late = Math.max(1, Math.round(-(leg.slackMinutes ?? 0) - buffer));
      if (gap < 0) return { tone: 'bad', text: `This class starts ${-gap} min before the previous one ends, so there is no time to walk from ${name(leg.from?.buildingId ?? null)}.` };
      if (gap === 0) return { tone: 'bad', text: `There is no break after the previous class and the walk takes ${walk}. You would arrive about ${late} min late.` };
      return { tone: 'bad', text: `Not enough time: the walk takes ${walk} but there are ${gap} min between classes. You would arrive about ${late} min late.` };
    }
    case 'tight': return { tone: 'warn', text: `Tight: leave by ${formatClock(leg.leaveBy!)}, which is before the previous class ends. The ${walk} walk leaves less than your ${buffer} min buffer.` };
    default:
      return leg.leaveBy === null
        ? { tone: 'ok', text: `${walk} walk from the start of your day.` }
        : { tone: 'ok', text: `Leave by ${formatClock(leg.leaveBy)}. ${walk} walk${leg.slackMinutes !== null ? `, ${leg.slackMinutes} min to spare` : ''}.` };
  }
}

export function SchedulePanel({ net, events, setEvents, settings, setSettings, opts, closedEdges, onOverlay, announce }: Props) {
  const { items } = useBuildingItems(net);
  const aliases = useMemo(() => buildAliasTable(net, CAMPUS_ALIASES), [net]);
  const [day, setDay] = useState(todayIndex());
  const [title, setTitle] = useState('');
  const [building, setBuilding] = useState<string | null>(null);
  const [days, setDays] = useState<boolean[]>(() => DAYS.map((_, i) => i === todayIndex()));
  const [start, setStart] = useState('09:00');
  const [end, setEnd] = useState('09:50');
  const [error, setError] = useState<string | null>(null);
  const [shown, setShown] = useState<string | null>(null);
  const [importNotes, setImportNotes] = useState<{ summary: string; warnings: string[] } | null>(null);
  const [notifyNote, setNotifyNote] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const name = (id: string | null) => { const i = id ? net.index.get(id) : undefined; return i === undefined ? 'Unknown building' : net.names[i]; };

  const planFor = (d: number): Leg[] => planDay(events.filter((e) => e.day === d), {
    net,
    originId: settings.originId,
    metresPerSecond: opts.paceMpm / 60,
    avoidStairs: opts.stairs === 'never',
    bufferMinutes: settings.bufferMinutes,
    crowdAmplitude: settings.crowd ? 0.4 : 0,
    closed: closedEdges,
  });
  const dayEvents = useMemo(() => events.filter((e) => e.day === day).sort((a, b) => a.start - b.start), [events, day]);
  const legs = useMemo(() => planFor(day), [events, day, net, settings, opts.paceMpm, opts.stairs, closedEdges]); // eslint-disable-line react-hooks/exhaustive-deps
  const conflicts = useMemo(() => detectConflicts(dayEvents), [dayEvents]);
  const summary = useMemo(() => summarize(legs), [legs]);
  const conflictDays = useMemo(() => DAYS.map((_, d) => detectConflicts(events.filter((e) => e.day === d)).length), [events]);

  // overlay: show the chosen walk on the map
  useEffect(() => {
    const leg = legs.find((l) => l.to.id === shown && l.path.length > 0);
    if (!leg) { onOverlay({ routes: [], markers: [], trace: null, fitKey: `schedule:none`, fitNodes: [] }); return; }
    onOverlay({ routes: [{ nodes: leg.path, role: 'leg' }], markers: [], trace: null, fitKey: `schedule:${leg.to.id}`, fitNodes: leg.path });
  }, [legs, shown, onOverlay]);
  useEffect(() => { setShown(null); }, [day]);

  // departure reminders: work while this page is open
  useEffect(() => {
    if (!settings.remind) return;
    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
    const todayLegs = planFor(todayIndex());
    const timers = upcomingReminders(todayLegs, settings.remindLead, nowMin, name).map((r) => {
      const ms = Math.max(0, (r.atMinute - nowMin) * 60_000);
      return window.setTimeout(() => {
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') new Notification('CampusFlow', { body: r.message });
        announce(r.message);
      }, ms);
    });
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [settings.remind, settings.remindLead, events, net, settings, opts.paceMpm, opts.stairs, closedEdges]); // eslint-disable-line react-hooks/exhaustive-deps

  const addClass = (e: React.FormEvent) => {
    e.preventDefault();
    const s = parseClockSafe(start), en = parseClockSafe(end);
    const chosen = days.map((on, i) => (on ? i : -1)).filter((i) => i >= 0);
    if (!title.trim()) return setError('Enter a class name.');
    if (s === null || en === null) return setError('Enter a start and end time.');
    if (en <= s) return setError('The end time must be after the start time.');
    if (chosen.length === 0) return setError('Choose at least one day.');
    if (events.length + chosen.length > MAX_EVENTS) return setError(`A schedule can hold up to ${MAX_EVENTS} classes.`);
    setError(null);
    setEvents((prev) => [...prev, ...chosen.map((d) => ({ id: uid(), title: title.trim().slice(0, 80), buildingId: building, locationText: building ? name(building) : undefined, day: d, start: s, end: en }))]);
    announce('Class added.');
    setTitle('');
  };

  const importFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 2_000_000) { setImportNotes({ summary: 'That file is larger than 2 MB, so it was not imported.', warnings: [] }); return; }
    try {
      const text = await file.text();
      const res = parseIcs(text, aliases, uid);
      const key = (e: ClassEvent) => `${e.title}|${e.day}|${e.start}|${e.end}`;
      let added = 0;
      setEvents((prev) => {
        const have = new Set(prev.map(key));
        const next = [...prev];
        for (const e of res.events) if (!have.has(key(e)) && next.length < MAX_EVENTS) { next.push(e); have.add(key(e)); added++; }
        return next;
      });
      const unmatched = res.events.filter((e) => !e.buildingId).length;
      setImportNotes({
        summary: res.events.length === 0 ? 'No timed classes were found in that file.' : `Found ${plural(res.events.length, 'class meeting')}${unmatched ? `. ${plural(unmatched, 'meeting')} need a building` : ''}.`,
        warnings: res.warnings.slice(0, 12),
      });
      announce(res.events.length ? 'Calendar imported.' : 'No classes found in that file.');
    } catch {
      setImportNotes({ summary: 'That file could not be read as a calendar.', warnings: [] });
    }
    if (fileRef.current) fileRef.current.value = '';
  };

  const toggleRemind = async (on: boolean) => {
    setNotifyNote(null);
    if (on && typeof Notification !== 'undefined' && Notification.permission === 'default') {
      const p = await Notification.requestPermission();
      if (p !== 'granted') setNotifyNote('Browser notifications are off, so reminders appear in this page while it is open.');
    } else if (on && (typeof Notification === 'undefined' || Notification.permission === 'denied')) setNotifyNote('Browser notifications are not available, so reminders appear in this page while it is open.');
    setSettings({ ...settings, remind: on });
  };

  const setBuildingFor = (id: string | null) => setBuilding(id);
  const assign = (ev: ClassEvent, id: string | null) => setEvents((prev) => prev.map((e) => (e.id === ev.id ? { ...e, buildingId: id, locationText: id ? name(id) : e.locationText } : e)));

  return (
    <div className="stack">
      <section aria-labelledby="week-h">
        <h2 id="week-h" className="h2">Week</h2>
        <div className="daypills" role="group" aria-label="Day of the week">
          {DAYS.map((d, i) => {
            const n = events.filter((e) => e.day === i).length;
            return (
              <button key={d} type="button" className={`daypill${day === i ? ' is-on' : ''}`} aria-pressed={day === i} onClick={() => setDay(i)}>
                <span>{d}</span>
                <span className="daypill-n">{n}<span className="sr-only"> {n === 1 ? 'class' : 'classes'}{conflictDays[i] > 0 ? ', has a conflict' : ''}</span>{conflictDays[i] > 0 && <span aria-hidden="true" className="daypill-flag">!</span>}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="day-h" aria-live="polite">
        <h2 id="day-h" className="h2">{FULL_DAYS[day]}</h2>
        {conflicts.length > 0 && (
          <div className="banner banner-bad" role="alert">
            <p className="banner-title">{plural(conflicts.length, 'time conflict')}</p>
            <ul>{conflicts.map((c) => <li key={c.a.id + c.b.id}>{c.a.title} and {c.b.title} overlap by {c.overlapMinutes} min.</li>)}</ul>
          </div>
        )}
        {dayEvents.length === 0 ? (
          <Empty title={`No classes on ${FULL_DAYS[day]}.`}>Add a class below, or import a calendar file.</Empty>
        ) : (
          <ol className="timeline">
            {legs.map((leg) => {
              const ev = leg.to;
              const d = describeLeg(leg, settings.bufferMinutes, name);
              return (
                <li key={ev.id} className="timeline-item">
                  <div className="tl-head">
                    <span className="tl-time">{formatClock(ev.start)}<span className="tl-dash"> to </span>{formatClock(ev.end)}</span>
                    <button type="button" className="btn btn-small btn-quiet" aria-label={`Remove ${ev.title}`} onClick={() => { setEvents((p) => p.filter((e) => e.id !== ev.id)); announce('Class removed.'); }}>Remove</button>
                  </div>
                  <p className="tl-title">{ev.title}</p>
                  {ev.buildingId ? <p className="tl-place">{name(ev.buildingId)}</p> : (
                    <div className="tl-assign">
                      <Combobox label={`Building for ${ev.title}${ev.locationText ? ` (${ev.locationText})` : ''}`} items={items} value={null} onChange={(id) => assign(ev, id)} placeholder="Choose a building" />
                    </div>
                  )}
                  <p className={`tl-leg tone-${d.tone}`}>{d.text}</p>
                  {leg.path.length > 1 && <button type="button" className="btn btn-small" aria-pressed={shown === ev.id} onClick={() => setShown(shown === ev.id ? null : ev.id)}>{shown === ev.id ? 'Hide walk on map' : 'Show walk on map'}</button>}
                </li>
              );
            })}
          </ol>
        )}
        {dayEvents.length > 0 && (
          <dl className="facts">
            <div><dt>Walks</dt><dd>{summary.walks}</dd></div>
            <div><dt>Walking distance</dt><dd>{fmtMetres(summary.metres)}</dd></div>
            <div><dt>Walking time</dt><dd>{fmtMinutes(summary.minutes)}</dd></div>
            <div><dt>Walks that need attention</dt><dd>{summary.problems}</dd></div>
          </dl>
        )}
      </section>

      <section aria-labelledby="add-h">
        <h2 id="add-h" className="h2">Add a class</h2>
        <form onSubmit={addClass} noValidate className="form">
          <div className="field"><label className="field-label" htmlFor="c-title">Class name</label><input id="c-title" className="input" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder="CS 111" aria-describedby={error ? 'c-error' : undefined} /></div>
          <Combobox label="Building" items={items} value={building} onChange={setBuildingFor} placeholder="Choose a building" inputId="c-building" />
          <fieldset className="daychecks"><legend className="field-label">Days</legend>
            {DAYS.map((d, i) => (
              <label key={d} className={`seg${days[i] ? ' is-on' : ''}`}><input type="checkbox" checked={days[i]} onChange={(e) => setDays((prev) => prev.map((v, k) => (k === i ? e.target.checked : v)))} /><span>{d}</span></label>
            ))}
          </fieldset>
          <div className="row">
            <div className="field"><label className="field-label" htmlFor="c-start">Starts</label><input id="c-start" className="input" type="time" value={start} onChange={(e) => setStart(e.target.value)} /></div>
            <div className="field"><label className="field-label" htmlFor="c-end">Ends</label><input id="c-end" className="input" type="time" value={end} onChange={(e) => setEnd(e.target.value)} /></div>
          </div>
          {error && <p id="c-error" className="note note-bad" role="alert">{error}</p>}
          <button type="submit" className="btn">Add class</button>
        </form>
      </section>

      <section aria-labelledby="ics-h">
        <h2 id="ics-h" className="h2">Import a calendar</h2>
        <p className="note">Export your class schedule as an .ics file from Google Calendar, Outlook or Apple Calendar. The file is read in this browser and never uploaded.</p>
        <div className="field"><label className="field-label" htmlFor="ics">Calendar file (.ics)</label><input ref={fileRef} id="ics" className="input" type="file" accept=".ics,text/calendar" onChange={(e) => importFile(e.target.files?.[0])} /></div>
        {importNotes && (
          <div className="banner" role="status">
            <p className="banner-title">{importNotes.summary}</p>
            {importNotes.warnings.length > 0 && <ul>{importNotes.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>}
          </div>
        )}
      </section>

      <section aria-labelledby="sset-h">
        <h2 id="sset-h" className="h2">Schedule settings</h2>
        <div className="field">
          <label className="field-label" htmlFor="buffer">Arrive early by {settings.bufferMinutes} min</label>
          <input id="buffer" className="range" type="range" min={0} max={15} step={1} value={settings.bufferMinutes} onChange={(e) => setSettings({ ...settings, bufferMinutes: Number(e.target.value) })} />
        </div>
        <Combobox label="Start each day at" items={items} value={settings.originId} onChange={(id) => setSettings({ ...settings, originId: id })} allowNone="No starting building" placeholder="No starting building" inputId="s-origin" />
        <label className="check"><input type="checkbox" checked={settings.crowd} onChange={(e) => setSettings({ ...settings, crowd: e.target.checked })} /><span>Allow extra time at class changes (modelled, up to 40% slower)</span></label>
        <label className="check"><input type="checkbox" checked={settings.remind} onChange={(e) => toggleRemind(e.target.checked)} /><span>Remind me before I need to leave</span></label>
        {settings.remind && (
          <div className="field">
            <label className="field-label" htmlFor="lead">Remind me {settings.remindLead} min before</label>
            <input id="lead" className="range" type="range" min={0} max={15} step={1} value={settings.remindLead} onChange={(e) => setSettings({ ...settings, remindLead: Number(e.target.value) })} />
          </div>
        )}
        {settings.remind && <p className="note">Reminders only fire while this page stays open.</p>}
        {notifyNote && <p className="note note-warn" role="status">{notifyNote}</p>}
        <p className="note">Walk checks use your pace and the “Never” stairs setting from the Route tab. The class-change allowance is a model, not measured crowd data.</p>
      </section>
    </div>
  );
}

function parseClockSafe(s: string): number | null {
  try { return parseClock(s); } catch { return null; }
}

import { avoidStairs as stairsFree, distanceCosts, walkSeconds, type CostVector } from './costs';
import { normalizeText } from '../lib/text';
import { CongestionProfile, earliestArrival } from './congestion';
import type { Network } from './network';
import { search } from './search';

export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
export const FULL_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

export interface ClassEvent {
  id: string;
  title: string;
  /** Node id of the building, or null when the location could not be matched. */
  buildingId: string | null;
  /** Free-text location as entered or imported. */
  locationText?: string;
  /** 0 = Monday ... 6 = Sunday. */
  day: number;
  /** Minutes after midnight. */
  start: number;
  end: number;
}

export const parseClock = (s: string): number => {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(s.trim());
  if (!m) throw new Error(`Invalid time: ${s}`);
  return Number(m[1]) * 60 + Number(m[2]);
};
export const formatClock = (min: number): string => {
  const m = Math.round(((min % 1440) + 1440) % 1440);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

export interface Conflict { a: ClassEvent; b: ClassEvent; overlapMinutes: number }

/** Events on the same day whose time ranges overlap. Back-to-back events (end == start) do not conflict. */
export function detectConflicts(events: ClassEvent[]): Conflict[] {
  const out: Conflict[] = [];
  for (let i = 0; i < events.length; i++)
    for (let j = i + 1; j < events.length; j++) {
      const a = events[i], b = events[j];
      if (a.day !== b.day) continue;
      const overlap = Math.min(a.end, b.end) - Math.max(a.start, b.start);
      if (overlap > 0) out.push({ a, b, overlapMinutes: overlap });
    }
  return out;
}

export type LegStatus = 'ok' | 'tight' | 'insufficient' | 'same-building' | 'unknown-location' | 'unreachable';

export interface Leg {
  from: ClassEvent | null;
  to: ClassEvent;
  status: LegStatus;
  distanceMetres: number;
  walkMinutes: number;
  /** Minutes of free time between the previous class ending and this one starting (null for the first event of the day). */
  gapMinutes: number | null;
  /** Clock minute to leave by to arrive `buffer` minutes before start. May be earlier than the previous class's end. */
  leaveBy: number | null;
  /** Spare minutes after walking and buffer. Negative means the walk cannot fit. */
  slackMinutes: number | null;
  path: number[];
}

export interface PlanOptions {
  net: Network;
  /** Node id where the day starts (e.g. residence). Optional. */
  originId?: string | null;
  metresPerSecond?: number;
  avoidStairs?: boolean;
  /** Minutes to arrive before class starts. */
  bufferMinutes?: number;
  /** Modeled class-change crowding amplitude (0 disables). Not measured data. */
  crowdAmplitude?: number;
  /** Extra edges (indices) to treat as closed. */
  closed?: Iterable<number>;
}

/** Evaluates each consecutive walk of a single day. Events must be on one day; they are sorted by start time. */
export function planDay(events: ClassEvent[], o: PlanOptions): Leg[] {
  const net = o.net, speed = o.metresPerSecond ?? 1.34, buffer = o.bufferMinutes ?? 5, amp = o.crowdAmplitude ?? 0;
  let dist: CostVector = distanceCosts(net);
  let secs: CostVector = walkSeconds(net, speed, 2);
  if (o.avoidStairs) { dist = stairsFree(net, dist); secs = stairsFree(net, secs); }
  if (o.closed) for (const e of o.closed) { dist[e] = Infinity; secs[e] = Infinity; }
  const profile = amp > 0 ? CongestionProfile.classChanges(amp) : CongestionProfile.none();
  const sorted = [...events].sort((a, b) => a.start - b.start || a.end - b.end);
  const legs: Leg[] = [];
  let prev: ClassEvent | null = null;
  let prevBuilding: string | null | undefined = o.originId ?? undefined;

  for (const ev of sorted) {
    const gap = prev ? ev.start - prev.end : null;
    const fromId = prev ? prev.buildingId : prevBuilding ?? null;
    const base = { from: prev, to: ev, gapMinutes: gap, path: [] as number[] };
    if (!ev.buildingId || (!fromId && (prev || o.originId))) {
      legs.push({ ...base, status: 'unknown-location', distanceMetres: 0, walkMinutes: 0, leaveBy: null, slackMinutes: null });
    } else if (!fromId) {
      // First event with no origin: nothing to walk from.
      legs.push({ ...base, status: 'ok', distanceMetres: 0, walkMinutes: 0, leaveBy: null, slackMinutes: null });
    } else if (fromId === ev.buildingId) {
      legs.push({ ...base, status: 'same-building', distanceMetres: 0, walkMinutes: 0, leaveBy: prev ? prev.end : null, slackMinutes: gap === null ? null : gap - buffer });
    } else {
      const s = net.index.get(fromId)!, t = net.index.get(ev.buildingId)!;
      const r = search(net, s, t, dist, 'astar');
      if (!r.found) legs.push({ ...base, status: 'unreachable', distanceMetres: 0, walkMinutes: 0, leaveBy: null, slackMinutes: null });
      else {
        const target = ev.start - buffer;
        const earliest = prev ? prev.end : null;
        let walkMinutes: number, leaveBy: number;
        if (amp > 0) {
          // Latest minute-by-minute departure that still arrives by `target` under the crowding model.
          leaveBy = target - Math.ceil(secs_minutes(net, r.nodes, secs));
          for (let d = target; d >= (earliest ?? target - 60); d--) {
            const tr = earliestArrival(net, s, t, secs, profile, d);
            if (tr.found && tr.arriveMinute <= target + 1e-9) { leaveBy = d; walkMinutes = Math.ceil(tr.arriveMinute - d); break; }
          }
          walkMinutes = Math.ceil(earliestArrival(net, s, t, secs, profile, leaveBy).arriveMinute - leaveBy);
        } else {
          walkMinutes = Math.ceil(secs_minutes(net, r.nodes, secs));
          leaveBy = target - walkMinutes;
        }
        const slack = earliest === null ? null : leaveBy - earliest;
        let status: LegStatus = 'ok';
        if (earliest !== null && slack! < 0) status = earliest + walkMinutes <= ev.start ? 'tight' : 'insufficient';
        legs.push({ ...base, status, distanceMetres: r.cost, walkMinutes, leaveBy, slackMinutes: slack, path: r.nodes });
      }
    }
    prev = ev; prevBuilding = ev.buildingId;
  }
  return legs;
}

function secs_minutes(net: Network, nodes: number[], secs: CostVector): number {
  let total = 0;
  for (let i = 1; i < nodes.length; i++) {
    let best = Infinity;
    for (let a = net.off[nodes[i - 1]]; a < net.off[nodes[i - 1] + 1]; a++) if (net.head[a] === nodes[i]) best = Math.min(best, secs[net.edgeOf[a]]);
    total += best;
  }
  return total / 60;
}

export interface DaySummary { walks: number; metres: number; minutes: number; problems: number }
export function summarize(legs: Leg[]): DaySummary {
  return {
    walks: legs.filter((l) => l.distanceMetres > 0).length,
    metres: legs.reduce((s, l) => s + l.distanceMetres, 0),
    minutes: legs.reduce((s, l) => s + l.walkMinutes, 0),
    problems: legs.filter((l) => l.status === 'insufficient' || l.status === 'tight' || l.status === 'unreachable').length,
  };
}

// ------------------------------------------------------------------ building matching and ICS import

const normalize = normalizeText;
const STOP = new Set(['hall', 'center', 'centre', 'building', 'the', 'college', 'room', 'rm']);

/** Aliases of the form "science" -> node id, derived from names plus commonly used short names that exist in the dataset. */
export function buildAliasTable(net: Network, extra: Record<string, string> = {}): Map<string, string> {
  const table = new Map<string, string>();
  for (let i = 0; i < net.n; i++) {
    if (net.categories[i] === 'junction') continue;
    const full = normalize(net.names[i]);
    table.set(full, net.ids[i]);
    const core = full.split(' ').filter((w) => !STOP.has(w)).join(' ');
    if (core && !table.has(core)) table.set(core, net.ids[i]);
    table.set(net.ids[i], net.ids[i]);
  }
  for (const [alias, id] of Object.entries(extra)) if (net.index.has(id)) table.set(normalize(alias), id);
  return table;
}

/** Returns the building mentioned in free text, or null if none or if several different buildings are mentioned. */
export function matchBuilding(text: string, aliases: Map<string, string>): string | null {
  const t = ` ${normalize(text)} `;
  let best: { id: string; len: number } | null = null, ambiguous = false;
  for (const [alias, id] of aliases) {
    if (!t.includes(` ${alias} `)) continue;
    if (!best || alias.length > best.len) { best = { id, len: alias.length }; ambiguous = false; }
    else if (alias.length === best.len && id !== best.id) ambiguous = true;
  }
  return best && !ambiguous ? best.id : null;
}

export interface IcsResult { events: ClassEvent[]; warnings: string[] }

const BYDAY: Record<string, number> = { MO: 0, TU: 1, WE: 2, TH: 3, FR: 4, SA: 5, SU: 6 };

/** Parses the subset of iCalendar used by course schedules: VEVENT with SUMMARY, LOCATION, DTSTART/DTEND and weekly RRULE BYDAY. */
export function parseIcs(text: string, aliases: Map<string, string>, makeId: () => string = () => crypto.randomUUID()): IcsResult {
  const warnings: string[] = [];
  const unfolded = text.replace(/\r?\n[ \t]/g, '');
  const lines = unfolded.split(/\r?\n/);
  const events: ClassEvent[] = [];
  const seen = new Set<string>();
  let cur: Record<string, { params: Record<string, string>; value: string }> | null = null;
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (line === 'BEGIN:VEVENT') { cur = {}; continue; }
    if (line === 'END:VEVENT' && cur) { addEvent(cur); cur = null; continue; }
    if (!cur) continue;
    const colon = line.indexOf(':');
    if (colon < 0) continue;
    const [name, ...paramParts] = line.slice(0, colon).split(';');
    const params: Record<string, string> = {};
    for (const p of paramParts) { const [k, v] = p.split('='); if (k && v) params[k.toUpperCase()] = v; }
    cur[name.toUpperCase()] = { params, value: line.slice(colon + 1) };
  }

  function addEvent(ev: NonNullable<typeof cur>) {
    const summary = unescape(ev.SUMMARY?.value ?? 'Untitled');
    if (!ev.DTSTART || !ev.DTEND) { warnings.push(`Skipped "${summary}": missing start or end time.`); return; }
    const s = parseIcsDate(ev.DTSTART.value, ev.DTSTART.params), e = parseIcsDate(ev.DTEND.value, ev.DTEND.params);
    if (!s || !e || s.allDay || e.allDay) { warnings.push(`Skipped "${summary}": all-day or unreadable time.`); return; }
    if (s.date !== e.date) { warnings.push(`Skipped "${summary}": spans several days.`); return; }
    if (e.minutes <= s.minutes) { warnings.push(`Skipped "${summary}": ends before it starts.`); return; }
    const tz = ev.DTSTART.params.TZID;
    if (tz && tz !== 'America/New_York' && !s.converted) warnings.push(`"${summary}" uses time zone ${tz}; times are kept exactly as written.`);
    const locationText = unescape(ev.LOCATION?.value ?? '');
    const buildingId = locationText ? matchBuilding(locationText, aliases) : null;
    if (!buildingId) warnings.push(`"${summary}": could not match location "${locationText || '(none)'}" to a campus building.`);
    let days: number[] = [s.weekday];
    const rule = ev.RRULE?.value;
    if (rule) {
      const parts = Object.fromEntries(rule.split(';').map((p) => p.split('=') as [string, string]));
      if (parts.FREQ === 'WEEKLY' && parts.BYDAY) {
        days = parts.BYDAY.split(',').map((d) => BYDAY[d.replace(/^[-+\d]+/, '')]).filter((d) => d !== undefined);
        if (!days.length) days = [s.weekday];
      } else if (parts.FREQ !== 'WEEKLY') warnings.push(`"${summary}": only weekly recurrence is supported; imported once on its start weekday.`);
    }
    for (const day of days) {
      const key = `${summary}|${day}|${s.minutes}|${e.minutes}`;
      if (seen.has(key)) continue;
      seen.add(key);
      events.push({ id: makeId(), title: summary, buildingId, locationText, day, start: s.minutes, end: e.minutes });
    }
  }
  return { events, warnings };
}

interface IcsDate { date: string; minutes: number; weekday: number; allDay: boolean; converted: boolean }

function parseIcsDate(value: string, params: Record<string, string>): IcsDate | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(value.trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (params.VALUE === 'DATE' || m[4] === undefined) return { date: `${m[1]}${m[2]}${m[3]}`, minutes: 0, weekday: 0, allDay: true, converted: false };
  let hh = Number(m[4]), mm = Number(m[5]), date = new Date(Date.UTC(y, mo - 1, d)), converted = false;
  if (m[7] === 'Z') {
    // UTC instant -> America/New_York wall clock (campus local time).
    const instant = new Date(Date.UTC(y, mo - 1, d, hh, mm));
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(instant);
    const get = (t: string) => Number(parts.find((p) => p.type === t)!.value);
    hh = get('hour') % 24; mm = get('minute'); date = new Date(Date.UTC(get('year'), get('month') - 1, get('day'))); converted = true;
  }
  const weekday = (date.getUTCDay() + 6) % 7;
  const iso = `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, '0')}${String(date.getUTCDate()).padStart(2, '0')}`;
  return { date: iso, minutes: hh * 60 + mm, weekday, allDay: false, converted };
}

const unescape = (s: string) => s.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();

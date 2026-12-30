import { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import campusCsv from '../../docs/data/campus.csv?raw';
import { describeLeg, SchedulePanel } from '../src/components/SchedulePanel';
import { buildNetwork, parseCampusCsv } from '../src/engine/network';
import { DEFAULT_SCHEDULE_SETTINGS, type ClassEvent, type RouteOptions, type ScheduleSettings } from '../src/state/types';
import { FULL_DAYS, parseClock, planDay, type Leg } from '../src/engine/schedule';

const net = buildNetwork(parseCampusCsv(campusCsv));

const ev = (id: string, title: string, building: string | null, start: string, end: string, day = 0): ClassEvent => ({ id, title, buildingId: building, day, start: parseClock(start), end: parseClock(end) });
const nameOf = (id: string | null) => (id === 'library' ? 'Musselman Library' : id === 'science' ? 'Science Center' : 'Unknown building');
const leg = (over: Partial<Leg>): Leg => ({
  from: ev('a', 'A', 'library', '09:00', '10:00'), to: ev('b', 'B', 'science', '10:10', '11:00'),
  status: 'ok', distanceMetres: 120, walkMinutes: 3, gapMinutes: 10, leaveBy: 10 * 60 + 2, slackMinutes: 2, path: [], ...over,
});

describe('describeLeg', () => {
  it('describes a walk that fits with its leave-by time and spare minutes', () => {
    expect(describeLeg(leg({}), 5, nameOf)).toEqual({ tone: 'ok', text: 'Leave by 10:02. 3 min walk, 2 min to spare.' });
  });
  it('describes the first walk of the day', () => {
    expect(describeLeg(leg({ from: null, leaveBy: null, slackMinutes: null, gapMinutes: null }), 5, nameOf).text).toBe('3 min walk from the start of your day.');
  });
  it('explains same-building and unknown-location without inventing a walk', () => {
    expect(describeLeg(leg({ status: 'same-building' }), 5, nameOf)).toMatchObject({ tone: 'info', text: expect.stringContaining('Same building') });
    expect(describeLeg(leg({ status: 'unknown-location' }), 5, nameOf)).toMatchObject({ tone: 'info', text: expect.stringContaining('Choose a building') });
  });
  it('names the building when no route exists', () => {
    expect(describeLeg(leg({ status: 'unreachable' }), 5, nameOf)).toMatchObject({ tone: 'bad', text: expect.stringContaining('Musselman Library') });
  });
  it('flags a tight walk without calling it late', () => {
    const d = describeLeg(leg({ status: 'tight', leaveBy: 9 * 60 + 58, slackMinutes: -2 }), 5, nameOf);
    expect(d.tone).toBe('warn');
    expect(d.text).toContain('leave by 09:58');
    expect(d.text).not.toContain('late');
  });

  describe('insufficient time', () => {
    it('reports lateness against the class start when there is a gap that is too short', () => {
      // previous ends 10:00, class starts 10:04, walk 6 min, buffer 5: arrives 10:06, two minutes late
      const events = [ev('a', 'A', 'library', '09:00', '10:00'), ev('b', 'B', 'science', '10:04', '11:00')];
      const [, l] = planDay(events, { net, metresPerSecond: 0.1, bufferMinutes: 5 });
      expect(l.status).toBe('insufficient');
      const d = describeLeg(l, 5, nameOf);
      const late = Number(/about (\d+) min late/.exec(d.text)?.[1]);
      expect(late).toBe(l.walkMinutes - 4);
      expect(d.text).toContain('there are 4 min between classes');
    });
    it('says classes overlap instead of printing a negative gap', () => {
      const d = describeLeg(leg({ status: 'insufficient', gapMinutes: -50, slackMinutes: -60 }), 5, nameOf);
      expect(d.tone).toBe('bad');
      expect(d.text).toContain('starts 50 min before the previous one ends');
      expect(d.text).not.toMatch(/-\d/);
    });
    it('handles back-to-back classes', () => {
      const d = describeLeg(leg({ status: 'insufficient', gapMinutes: 0, slackMinutes: -8, walkMinutes: 3 }), 5, nameOf);
      expect(d.text).toContain('no break');
      expect(d.text).toContain('about 3 min late');
    });
  });
});

function Harness({ initial = [] as ClassEvent[] }) {
  const [events, setEvents] = useState<ClassEvent[]>(initial);
  const [settings, setSettings] = useState<ScheduleSettings>(DEFAULT_SCHEDULE_SETTINGS);
  const opts: RouteOptions = { paceMpm: 80, stairs: 'allow' };
  return <SchedulePanel net={net} events={events} setEvents={setEvents} settings={settings} setSettings={setSettings} opts={opts} closedEdges={new Set()} onOverlay={() => undefined} announce={() => undefined} />;
}

// The panel opens on today's weekday, so tests choose a day explicitly instead of depending on the calendar.
const pickDay = (user: ReturnType<typeof userEvent.setup>, abbreviation: string) =>
  user.click(within(screen.getByRole('group', { name: 'Day of the week' })).getByRole('button', { name: new RegExp(`^${abbreviation}`) }));

describe('SchedulePanel', () => {
  it('titles each day with its full weekday name', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const pills = within(screen.getByRole('group', { name: 'Day of the week' })).getAllByRole('button');
    expect(pills).toHaveLength(7);
    for (let i = 0; i < 7; i++) {
      await user.click(pills[i]);
      expect(screen.getByRole('heading', { level: 2, name: FULL_DAYS[i] })).toBeInTheDocument();
    }
  });

  it('validates the add-class form with specific messages', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const add = () => user.click(screen.getByRole('button', { name: 'Add class' }));
    await add();
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a class name.');
    await user.type(screen.getByLabelText('Class name'), 'CS 111');
    fireEvent.change(screen.getByLabelText('Starts'), { target: { value: '10:00' } });
    fireEvent.change(screen.getByLabelText('Ends'), { target: { value: '09:00' } });
    await add();
    expect(screen.getByRole('alert')).toHaveTextContent('The end time must be after the start time.');
    fireEvent.change(screen.getByLabelText('Ends'), { target: { value: '10:50' } });
    for (const box of within(screen.getByRole('group', { name: 'Days' })).getAllByRole('checkbox')) if ((box as HTMLInputElement).checked) await user.click(box);
    await add();
    expect(screen.getByRole('alert')).toHaveTextContent('Choose at least one day.');
  });

  it('adds classes to the chosen day, flags an overlap, and removes a class', async () => {
    const user = userEvent.setup();
    render(<Harness initial={[ev('1', 'MATH 231', 'library', '10:00', '10:50'), ev('2', 'HIST 101', 'science', '10:30', '11:20')]} />);
    await pickDay(user, 'Mon');
    expect(screen.getByRole('alert')).toHaveTextContent('1 time conflict');
    expect(screen.getByRole('alert')).toHaveTextContent('MATH 231 and HIST 101 overlap by 20 min.');
    // the second class starts before the first ends, which must not be described as a negative gap
    expect(screen.getByText(/starts 20 min before the previous one ends/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/-\d+ min apart/);
    await user.click(screen.getByRole('button', { name: /Remove HIST 101/ }));
    expect(screen.queryByText('HIST 101', { selector: '.tl-title' })).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows an empty state for a day without classes', () => {
    render(<Harness />);
    expect(screen.getByText(/No classes on/)).toBeInTheDocument();
  });

  it('imports an .ics file, matches buildings, and reports what needs attention', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const ics = [
      'BEGIN:VCALENDAR', 'VERSION:2.0',
      'BEGIN:VEVENT', 'UID:1', 'DTSTART;TZID=America/New_York:20260126T090000', 'DTEND;TZID=America/New_York:20260126T095000', 'RRULE:FREQ=WEEKLY;BYDAY=MO,WE', 'SUMMARY:CS 111', 'LOCATION:Science Center 110', 'END:VEVENT',
      'BEGIN:VEVENT', 'UID:2', 'DTSTART;TZID=America/New_York:20260126T110000', 'DTEND;TZID=America/New_York:20260126T115000', 'RRULE:FREQ=WEEKLY;BYDAY=MO', 'SUMMARY:ART 101', 'LOCATION:Somewhere unknown', 'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    const file = new File([ics], 'classes.ics', { type: 'text/calendar' });
    await user.upload(screen.getByLabelText('Calendar file (.ics)'), file);
    expect(await screen.findByText(/Found 3 class meetings/)).toBeInTheDocument();
    expect(screen.getByText(/1 meeting need a building/)).toBeInTheDocument();
    // Monday lists both classes
    await pickDay(user, 'Mon');
    expect(screen.getByText('CS 111', { selector: '.tl-title' })).toBeInTheDocument();
    expect(screen.getByText('ART 101', { selector: '.tl-title' })).toBeInTheDocument();
    expect(screen.getAllByText('Science Center').length).toBeGreaterThan(0);
  });

  it('rejects a file larger than 2 MB without reading it', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const big = new File([new Uint8Array(2_000_001)], 'huge.ics', { type: 'text/calendar' });
    await user.upload(screen.getByLabelText('Calendar file (.ics)'), big);
    expect(await screen.findByText(/larger than 2 MB/)).toBeInTheDocument();
  });
});

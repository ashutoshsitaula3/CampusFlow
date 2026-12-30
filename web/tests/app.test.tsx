import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import miniOsm from './fixtures/mini-campus.osm?raw';
import { convertOsm, parseOsmText } from '../src/import/osm';

type Handler = (url: string) => { ok: boolean; status: number; body?: unknown };
const respond = (h: Handler) => vi.fn(async (input: unknown) => { const r = h(String(input)); return { ok: r.ok, status: r.status, json: async () => r.body ?? {} }; });
const none: Handler = () => ({ ok: false, status: 404 });

beforeEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  vi.stubGlobal('fetch', respond(none));
});
afterEach(() => { vi.unstubAllGlobals(); });

const sign = async () => screen.findByRole('group', { name: /^Route to / });
const metresOf = (el: HTMLElement) => Number(/: ([\d.]+) (kilo)?metres/.exec(el.getAttribute('aria-label') ?? '')?.[1]) * (/kilometres/.test(el.getAttribute('aria-label') ?? '') ? 1000 : 1);
async function choose(user: ReturnType<typeof userEvent.setup>, field: string, text: string) {
  const box = screen.getByRole('combobox', { name: field });
  await user.click(box);
  await user.keyboard('{Control>}a{/Control}');
  await user.keyboard(text);
  await user.keyboard('{Enter}');
}

describe('first visit', () => {
  it('opens on an example route, names it on the sign, and states that the data is simulated', async () => {
    render(<App />);
    const s = await sign();
    expect(s).toHaveAccessibleName(/Route to Pennsylvania Hall: 210 metres, 3 min walk/);
    expect(screen.getByRole('heading', { level: 1, name: 'CampusFlow' })).toBeInTheDocument();
    expect(screen.getAllByText('Simulated data').length).toBeGreaterThan(0);
    expect(screen.getByText(/None of this route is surveyed/)).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Best route/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /Alternative 1/ })).toBeInTheDocument();
  });

  it('shows a loading message before the planner appears', async () => {
    render(<App />);
    expect(screen.getByText('Loading map data')).toBeInTheDocument();
    await sign();
    expect(screen.queryByText('Loading map data')).not.toBeInTheDocument();
  });

  it('survives corrupt saved settings by falling back to defaults', async () => {
    localStorage.setItem('campusflow.v2.opts', '{"paceMpm":"fast"}');
    localStorage.setItem('campusflow.v2.saved.gettysburg-schematic', 'not json');
    localStorage.setItem('campusflow.v2.closures.gettysburg-schematic', '[{"key":5}]');
    render(<App />);
    await sign();
    expect(screen.getByLabelText(/Walking pace: 80 m\/min/)).toBeInTheDocument();
    expect(screen.getByText(/No paths are closed/)).toBeInTheDocument();
  });
});

describe('route planning', () => {
  it('updates the sign when the destination changes, and swapping exchanges the endpoints', async () => {
    const user = userEvent.setup();
    render(<App />);
    await sign();
    await choose(user, 'To', 'science');
    expect(await screen.findByRole('group', { name: /^Route to Science Center/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Swap start and destination' }));
    expect(await screen.findByRole('group', { name: /^Route to College Union Building/ })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'From' })).toHaveValue('Science Center');
  });

  it('the stairs setting changes the route and the message about stairs', async () => {
    const user = userEvent.setup();
    render(<App />);
    await sign();
    await choose(user, 'From', 'musselman');
    await choose(user, 'To', 'pennsylvania');
    const direct = metresOf(await sign());
    expect(screen.getByText(/uses 1 set of stairs/)).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Never' }));
    await waitFor(() => expect(screen.queryByText(/uses 1 set of stairs/)).not.toBeInTheDocument());
    expect(metresOf(await sign())).toBeGreaterThan(direct);
    expect(screen.getByText(/Exclude mapped stairs/)).toBeInTheDocument();
  });

  it('walking pace changes the time but not the distance', async () => {
    render(<App />);
    const before = await sign();
    const metres = metresOf(before);
    const labelBefore = before.getAttribute('aria-label'); // React updates the element in place, so capture the text now
    // jsdom does not implement arrow keys on range inputs, so set the value directly: 40 m/min is half the default pace
    fireEvent.change(screen.getByLabelText(/Walking pace/), { target: { value: '40' } });
    await screen.findByLabelText(/Walking pace: 40 m\/min/);
    const after = await sign();
    expect(metresOf(after)).toBe(metres);
    expect(labelBefore).toMatch(/: 210 metres, 3 min walk/);
    expect(after.getAttribute('aria-label')).toMatch(/: 210 metres, 6 min walk/); // 210 m at 40 m/min is 5.25 min, rounded up
  });

  it('saves a route per dataset, lists it by name, and deletes it', async () => {
    const user = userEvent.setup();
    render(<App />);
    await sign();
    await user.click(screen.getByRole('button', { name: 'Save route' }));
    expect(screen.getByRole('button', { name: 'Route saved' })).toBeDisabled();
    const stored = JSON.parse(localStorage.getItem('campusflow.v2.saved.gettysburg-schematic')!);
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ from: 'cub', to: 'penn', stairs: 'allow', paceMpm: 80 });
    expect(screen.getByRole('button', { name: 'Open College Union Building to Pennsylvania Hall' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Delete College Union Building to Pennsylvania Hall' }));
    expect(screen.getByText(/Saved routes appear here/)).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('campusflow.v2.saved.gettysburg-schematic')!)).toEqual([]);
  });

  it('remembers the chosen route across a reload', async () => {
    const user = userEvent.setup();
    const first = render(<App />);
    await sign();
    await choose(user, 'To', 'science');
    await screen.findByRole('group', { name: /^Route to Science Center/ });
    first.unmount();
    render(<App />);
    expect(await screen.findByRole('group', { name: /^Route to Science Center/ })).toBeInTheDocument();
  });

  it('logs walks and summarises them', async () => {
    const user = userEvent.setup();
    render(<App />);
    await sign();
    await user.click(screen.getByRole('button', { name: 'Log this walk' }));
    await user.click(screen.getByRole('button', { name: 'Log this walk' }));
    await user.click(screen.getByText('Walk log'));
    const log = screen.getByText('Walks logged').closest('div')!;
    expect(within(log).getByText('2')).toBeInTheDocument();
    expect(screen.getByText(/Most frequent destinations/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear walk log' }));
    expect(screen.getByText(/records planned distances and times only/)).toBeInTheDocument();
  });
});

describe('other sections', () => {
  it('plans errands in the best order and reports the saving', async () => {
    const user = userEvent.setup();
    render(<App />);
    await sign();
    await user.click(screen.getByRole('tab', { name: 'Errands' }));
    expect(screen.getByRole('tabpanel')).toHaveAccessibleName('Errands');
    expect(screen.getByText('Tick at least one stop.')).toBeInTheDocument();
    for (const name of ['Dining Center', 'Hanson Hall', 'Science Center', 'Musselman Library']) await user.click(screen.getByRole('checkbox', { name }));
    expect(screen.getByText('Total walk')).toBeInTheDocument();
    expect(screen.getByText(/Exact: every order was considered \(4 stops\)/)).toBeInTheDocument();
    const legs = document.querySelectorAll('.legs .leg');
    expect(legs).toHaveLength(4);
  });

  it('shows the three algorithms agreeing on distance, with A* settling no more places than Dijkstra', async () => {
    const user = userEvent.setup();
    render(<App />);
    await sign();
    await user.click(screen.getByRole('tab', { name: 'Algorithms' }));
    const table = await screen.findByRole('table', { name: /Work done by each algorithm/ });
    const rows = within(table).getAllByRole('row').slice(1).map((r) => [...r.querySelectorAll('th,td')].map((c) => c.textContent!));
    expect(rows.map((r) => r[0].replace(/\d+ of \d+ places settled/, ''))).toEqual(['Dijkstra', 'A*', 'Bidirectional']);
    expect(new Set(rows.map((r) => r[3])).size).toBe(1);
    expect(Number(rows[1][1])).toBeLessThanOrEqual(Number(rows[0][1]));
  });

  it('steps through a search, one move at a time, and shows the result at the end', async () => {
    const user = userEvent.setup();
    render(<App />);
    await sign();
    await user.click(screen.getByRole('tab', { name: 'Algorithms' }));
    expect(screen.getByText(/Ready\. Press Play/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Step forward' }));
    expect(screen.getByText(/Step 1 of \d+/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Step back' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Show result' }));
    expect(screen.getByText(/^Finished\. \d+ places? settled, route length 210 m\./)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Step forward' })).toBeDisabled();
  });

  it('asks for a route first when the lab has nothing to replay', async () => {
    const user = userEvent.setup();
    localStorage.setItem('campusflow.v2.from.gettysburg-schematic', 'null');
    localStorage.setItem('campusflow.v2.to.gettysburg-schematic', 'null');
    render(<App />);
    await screen.findByRole('tab', { name: 'Route' });
    expect(screen.getByText('Pick a start and a destination.')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Algorithms' }));
    expect(screen.getByText(/Choose a start and destination on the Route tab/)).toBeInTheDocument();
  });
});

describe('theme', () => {
  it('toggles, applies and remembers the theme', async () => {
    const user = userEvent.setup();
    const first = render(<App />);
    await sign();
    const toggle = screen.getByRole('button', { name: 'Dark theme' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(JSON.parse(localStorage.getItem('campusflow.v2.theme')!)).toBe('dark');
    first.unmount();
    render(<App />);
    await sign();
    expect(document.documentElement.dataset.theme).toBe('dark');
    await user.click(screen.getByRole('button', { name: 'Dark theme' }));
    expect(document.documentElement.dataset.theme).toBe('light');
  });
});

describe('map data', () => {
  it('describes the built-in dataset honestly and offers the OSM import', async () => {
    const user = userEvent.setup();
    render(<App />);
    await sign();
    await user.click(screen.getByRole('tab', { name: 'Data' }));
    expect(screen.getByText(/Simulated data\./)).toBeInTheDocument();
    expect(screen.getByText('37 (1 with stairs)')).toBeInTheDocument();
    expect(screen.getByText(/No path in this dataset is surveyed/)).toBeInTheDocument();
    expect(screen.getByLabelText(/OSM file/)).toBeInTheDocument();
  });

  it('imports an OpenStreetMap file in the browser, reports what it kept, and switches to it', async () => {
    const user = userEvent.setup();
    render(<App />);
    await sign();
    await user.click(screen.getByRole('tab', { name: 'Data' }));
    await user.type(screen.getByLabelText('Name for this map'), 'Mini fixture');
    await user.upload(screen.getByLabelText(/OSM file/), new File([miniOsm], 'mini-campus.osm', { type: 'application/xml' }));
    expect(await screen.findByText(/^Ready: /)).toBeInTheDocument();
    expect(screen.getByText(/named buildings? routable/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Use this map' }));
    await waitFor(() => expect(document.querySelector('.titleblock-name')).toHaveTextContent('Mini fixture'));
    expect(document.querySelector('.titleblock-kind')).toHaveTextContent('OpenStreetMap data');
    await screen.findByRole('tab', { name: 'Route' });
    expect(screen.getAllByText(/Pick a start and a destination\./).length).toBeGreaterThan(0);
  });

  it('rejects a file that is not OpenStreetMap data with a reason', async () => {
    const user = userEvent.setup();
    render(<App />);
    await sign();
    await user.click(screen.getByRole('tab', { name: 'Data' }));
    await user.upload(screen.getByLabelText(/OSM file/), new File(['hello world'], 'notes.osm'));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Unrecognised file: expected OSM XML or Overpass JSON/);
  });
});

describe('published datasets', () => {
  const mini = convertOsm(parseOsmText(miniOsm), { id: 'mini-pub', title: 'Published mini' }).dataset;
  const server: Handler = (url) => {
    if (url.endsWith('datasets/index.json')) return { ok: true, status: 200, body: { datasets: [{ id: 'mini-pub', title: 'Published mini', file: 'mini-pub.json', default: true }] } };
    if (url.endsWith('datasets/mini-pub.json')) return { ok: true, status: 200, body: mini };
    return { ok: false, status: 404 };
  };

  it('uses a published dataset marked as default and offers the built-in map as well', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('fetch', respond(server));
    render(<App />);
    await waitFor(() => expect(document.querySelector('.titleblock-name')).toHaveTextContent('Published mini'));
    await user.click(screen.getByRole('tab', { name: 'Data' }));
    const select = screen.getByRole('combobox', { name: 'Dataset' });
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Gettysburg College schematic', 'Published mini']);
    await user.selectOptions(select, 'gettysburg-schematic');
    await waitFor(() => expect(document.querySelector('.titleblock-name')).toHaveTextContent('Gettysburg College schematic'));
    expect(JSON.parse(localStorage.getItem('campusflow.v2.dataset')!)).toBe('gettysburg-schematic');
  });

  it('explains a failed download and falls back to the built-in map', async () => {
    const user = userEvent.setup();
    localStorage.setItem('campusflow.v2.dataset', JSON.stringify('mini-pub'));
    vi.stubGlobal('fetch', respond((url) => (url.endsWith('datasets/index.json') ? server(url) : { ok: false, status: 500 })));
    render(<App />);
    expect(await screen.findByRole('alert')).toHaveTextContent('The map data could not be loaded.');
    expect(screen.getByRole('alert')).toHaveTextContent(/HTTP 500/);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Use the built-in map instead' }));
    await sign();
    expect(document.querySelector('.titleblock-name')).toHaveTextContent('Gettysburg College schematic');
  });
});

import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Combobox, rank, type ComboItem } from '../src/components/Combobox';

const ITEMS: ComboItem[] = [
  { id: 'cub', label: 'College Union Building', keywords: 'cub union' },
  { id: 'library', label: 'Musselman Library', keywords: 'library' },
  { id: 'science', label: 'Science Center' },
  { id: 'penn', label: 'Pennsylvania Hall', keywords: 'penn' },
  { id: 'paul', label: 'Paul Hall' },
];

describe('rank', () => {
  it('orders prefix, word-prefix, substring, then keyword matches, and rejects non-matches', () => {
    expect(rank('col', ITEMS[0])).toBe(0);
    expect(rank('union', ITEMS[0])).toBe(1);
    expect(rank('nio', ITEMS[0])).toBe(2);
    expect(rank('cub', ITEMS[0])).toBe(3);
    expect(rank('zzz', ITEMS[0])).toBeNull();
  });
  it('matches every word of a multi-word query against word starts', () => {
    expect(rank('sci cen', ITEMS[2])).toBe(1);
    expect(rank('sci xyz', ITEMS[2])).toBeNull();
  });
  it('ignores case, punctuation and accents', () => {
    expect(rank('PENN.', ITEMS[3])).toBe(0);
    expect(rank('músselman', { id: 'x', label: 'Musselman Library' })).toBe(0);
    expect(rank('cafe', { id: 'y', label: 'Café Gettysburg' })).toBe(0);
    expect(rank('café', { id: 'y', label: 'Cafe Gettysburg' })).toBe(0);
  });
  it('treats an empty query as matching everything equally', () => {
    expect(rank('', ITEMS[0])).toBe(0);
    expect(rank('   ', ITEMS[4])).toBe(0);
  });
});

function Harness({ initial = null, onChange, favorites, allowNone }: { initial?: string | null; onChange?: (id: string | null) => void; favorites?: Set<string>; allowNone?: string }) {
  const [value, setValue] = useState<string | null>(initial);
  return <Combobox label="From" items={ITEMS} value={value} favorites={favorites} allowNone={allowNone} onChange={(id) => { setValue(id); onChange?.(id); }} placeholder="Choose" />;
}

describe('Combobox', () => {
  it('exposes the combobox pattern: role, label, expanded state and a controlled listbox', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const input = screen.getByRole('combobox', { name: 'From' });
    expect(input).toHaveAttribute('aria-expanded', 'false');
    await user.click(input);
    expect(input).toHaveAttribute('aria-expanded', 'true');
    const list = screen.getByRole('listbox', { name: 'From suggestions' });
    expect(input).toHaveAttribute('aria-controls', list.id);
    expect(within(list).getAllByRole('option')).toHaveLength(5);
  });

  it('filters while typing and announces the active option through aria-activedescendant', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const input = screen.getByRole('combobox');
    await user.type(input, 'pa');
    const options = screen.getAllByRole('option').map((o) => o.textContent);
    expect(options).toEqual(['Paul Hall', 'Pennsylvania Hall'].sort((a, b) => a.localeCompare(b)).filter((o) => options.includes(o)));
    expect(options).toContain('Paul Hall');
    expect(options).not.toContain('Science Center');
    const active = screen.getAllByRole('option')[0];
    expect(input).toHaveAttribute('aria-activedescendant', active.id);
  });

  it('chooses with ArrowDown and Enter, then closes', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const input = screen.getByRole('combobox');
    await user.type(input, 'sci');
    await user.keyboard('{Enter}');
    expect(onChange).toHaveBeenCalledWith('science');
    expect(input).toHaveValue('Science Center');
    expect(input).toHaveAttribute('aria-expanded', 'false');

    await user.click(input);
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}');
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('Escape closes the list and restores the chosen building', async () => {
    const user = userEvent.setup();
    render(<Harness initial="library" />);
    const input = screen.getByRole('combobox');
    expect(input).toHaveValue('Musselman Library');
    await user.click(input);
    await user.keyboard('{Control>}a{/Control}zzz');
    expect(screen.getByText(/No building matches/)).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(input).toHaveValue('Musselman Library');
    expect(input).toHaveAttribute('aria-expanded', 'false');
  });

  it('leaving the field with an exact name selects it, and with garbage restores the previous choice', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness initial="library" onChange={onChange} />);
    const input = screen.getByRole('combobox');
    await user.click(input);
    await user.keyboard('{Control>}a{/Control}penn');
    await user.keyboard('{Control>}a{/Control}pennsylvania hall');
    await user.tab();
    expect(onChange).toHaveBeenLastCalledWith('penn');

    await user.click(input);
    await user.keyboard('{Control>}a{/Control}nonsense');
    await user.tab();
    expect(input).toHaveValue('Pennsylvania Hall');
  });

  it('offers a none choice when allowed and reports null', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness initial="cub" allowNone="No starting building" onChange={onChange} />);
    await user.click(screen.getByRole('combobox'));
    await user.click(screen.getByRole('option', { name: 'No starting building' }));
    expect(onChange).toHaveBeenCalledWith(null);
    expect(screen.getByRole('combobox')).toHaveValue('');
  });

  it('lists favourites first among equally good matches and marks them', async () => {
    const user = userEvent.setup();
    render(<Harness favorites={new Set(['penn'])} />);
    await user.click(screen.getByRole('combobox'));
    const first = screen.getAllByRole('option')[0];
    expect(first).toHaveTextContent('Pennsylvania Hall');
    expect(within(first).getByLabelText('favorite')).toBeInTheDocument();
  });

  it('shows at most eight suggestions', async () => {
    const many = Array.from({ length: 30 }, (_, i): ComboItem => ({ id: `b${i}`, label: `Building ${String(i).padStart(2, '0')}` }));
    const user = userEvent.setup();
    render(<Combobox label="To" items={many} value={null} onChange={() => undefined} />);
    await user.click(screen.getByRole('combobox'));
    expect(screen.getAllByRole('option')).toHaveLength(8);
  });
});

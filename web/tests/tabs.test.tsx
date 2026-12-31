import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { TabBar, TabPanel, TAB_LABELS } from '../src/components/Tabs';
import type { Tab } from '../src/state/types';

function Harness() {
  const [tab, setTab] = useState<Tab>('route');
  return (
    <>
      <TabBar tab={tab} onChange={setTab} />
      {(Object.keys(TAB_LABELS) as Tab[]).map((t) => <TabPanel key={t} tab={t} active={tab}>Panel {t}</TabPanel>)}
    </>
  );
}

describe('TabBar', () => {
  it('follows the tabs pattern: one selected tab, roving tabindex, panel labelled by its tab', () => {
    render(<Harness />);
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['Route', 'Reach', 'Meet', 'Errands', 'Schedule', 'Algorithms', 'Data']);
    expect(tabs.filter((t) => t.getAttribute('aria-selected') === 'true')).toHaveLength(1);
    expect(tabs.map((t) => t.tabIndex)).toEqual([0, -1, -1, -1, -1, -1, -1]);
    const panel = screen.getByRole('tabpanel');
    expect(panel).toHaveAccessibleName('Route');
    expect(panel).toHaveTextContent('Panel route');
    expect(screen.getAllByRole('tabpanel')).toHaveLength(1);
  });

  it('moves with arrow keys, wrapping at both ends, and Home and End', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const names = () => screen.getByRole('tab', { selected: true }).textContent;
    screen.getByRole('tab', { name: 'Route' }).focus();
    await user.keyboard('{ArrowRight}');
    expect(names()).toBe('Reach');
    expect(screen.getByRole('tab', { name: 'Reach' })).toHaveFocus();
    await user.keyboard('{End}');
    expect(names()).toBe('Data');
    await user.keyboard('{ArrowRight}');
    expect(names()).toBe('Route');
    await user.keyboard('{ArrowLeft}');
    expect(names()).toBe('Data');
    await user.keyboard('{Home}');
    expect(names()).toBe('Route');
  });

  it('renders only the active panel', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('tab', { name: 'Schedule' }));
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Panel schedule');
    expect(screen.queryByText('Panel route')).not.toBeInTheDocument();
  });
});

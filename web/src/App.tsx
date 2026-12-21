import { useCallback, useEffect, useRef, useState } from 'react';
import { Planner } from './components/Planner';
import { ErrorBoundary, ErrorState, Loading } from './components/Status';
import { usePersisted } from './lib/storage';
import { PROVENANCE_LABEL } from './lib/legend';
import { isNullableString } from './state/types';
import { SCHEMATIC_ID, useDatasets } from './state/useDatasets';
import { useTheme } from './state/useTheme';

function Wordmark() {
  return (
    <h1 className="wordmark">
      <svg viewBox="0 0 28 28" width="26" height="26" aria-hidden="true" className="wordmark-glyph">
        <rect x="2" y="17" width="9" height="9" rx="1.5" className="wm-a" />
        <rect x="17" y="2" width="9" height="9" rx="1.5" className="wm-b" />
        <path d="M6.5 17V12.5H21.5V11" className="wm-path" />
      </svg>
      <span>CampusFlow</span>
    </h1>
  );
}

function SourceSample({ provenance }: { provenance: string }) {
  const cls = provenance === 'simulated' ? 'edge-simulated' : provenance === 'surveyed' ? 'edge-surveyed' : 'edge-osm';
  return <svg width="30" height="10" aria-hidden="true" className="source-sample"><line x1="1" y1="5" x2="29" y2="5" className={`edge ${cls} legend-line`} /></svg>;
}

export default function App() {
  const [theme, toggleTheme] = useTheme();
  const [pref, setPref] = usePersisted<string | null>('campusflow.v2.dataset', null, isNullableString);
  const datasets = useDatasets(pref);
  const [live, setLive] = useState({ text: '', n: 0 });
  const [toastText, setToastText] = useState<string | null>(null);
  const timer = useRef(0);

  const announce = useCallback((text: string) => setLive((p) => ({ text, n: p.n + 1 })), []);
  const toast = useCallback((text: string) => {
    announce(text);
    setToastText(text);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToastText(null), 4000);
  }, [announce]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const { state, entries, currentId, select, addImported, retry } = datasets;
  const onSelect = useCallback((id: string) => {
    select(id);
    if (entries.find((e) => e.id === id)?.kind !== 'imported') setPref(id);
  }, [select, entries, setPref]);
  const onImport = useCallback((ds: Parameters<typeof addImported>[0]) => { addImported(ds); toast(`Now using ${ds.title}.`); }, [addImported, toast]);

  const ds = state.status === 'ready' ? state.network.dataset : null;

  return (
    <div className="app">
      <a className="skip" href="#planner">Skip to the planner</a>
      <header className="masthead">
        <Wordmark />
        {ds && (
          <div className="titleblock">
            <p className="titleblock-name">{ds.title}</p>
            <p className="titleblock-kind"><SourceSample provenance={ds.provenance} /><span>{PROVENANCE_LABEL[ds.provenance] ?? ds.provenance}</span></p>
          </div>
        )}
        <button type="button" className="theme-btn" aria-pressed={theme === 'dark'} onClick={toggleTheme}>
          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
            {theme === 'dark'
              ? <path d="M16.5 12.2A7 7 0 0 1 7.8 3.5a7 7 0 1 0 8.7 8.7z" fill="currentColor" />
              : <g fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><circle cx="10" cy="10" r="3.6" /><path d="M10 2v2M10 16v2M2 10h2M16 10h2M4.3 4.3l1.4 1.4M14.3 14.3l1.4 1.4M4.3 15.7l1.4-1.4M14.3 5.7l1.4-1.4" /></g>}
          </svg>
          <span>Dark theme</span>
        </button>
      </header>

      {state.status === 'loading' && <Loading label="Loading map data" />}
      {state.status === 'error' && (
        <div className="status-wrap">
          <ErrorState title="The map data could not be loaded." detail={state.message} action={{ label: 'Try again', onClick: retry }} />
          {currentId !== SCHEMATIC_ID && <button type="button" className="btn btn-quiet" onClick={() => onSelect(SCHEMATIC_ID)}>Use the built-in map instead</button>}
        </div>
      )}
      {state.status === 'ready' && (
        <ErrorBoundary>
          <Planner key={state.network.dataset.id} net={state.network} entries={entries} currentId={currentId} onSelectDataset={onSelect} onImport={onImport} announce={announce} toast={toast} />
        </ErrorBoundary>
      )}

      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">{live.text}{live.n % 2 ? '\u00A0' : ''}</div>
      {toastText && <div className="toast" aria-hidden="true">{toastText}</div>}
    </div>
  );
}

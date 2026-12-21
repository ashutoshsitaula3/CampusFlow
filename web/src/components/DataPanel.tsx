import { useMemo, useRef, useState } from 'react';
import type { Network } from '../engine/network';
import type { Dataset } from '../engine/types';
import { convertOsm, OSM_ATTRIBUTION, parseOsmText, type ImportReport } from '../import/osm';
import { fmtMetres, fmtPercent, plural } from '../lib/format';
import { LINE_LABELS, PROVENANCE_LABEL, PROVENANCE_NOTE, SOURCE_ORDER } from '../lib/legend';
import type { DatasetEntry } from '../state/useDatasets';
import { ErrorState } from './Status';

const MAX_FILE_BYTES = 25_000_000;

interface Props {
  net: Network;
  entries: DatasetEntry[];
  currentId: string;
  onSelect: (id: string) => void;
  onImport: (ds: Dataset) => void;
}

const slug = (s: string) => s.toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'campus';

export function download(name: string, text: string, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function DataPanel({ net, entries, currentId, onSelect, onImport }: Props) {
  const ds = net.dataset;
  const fileRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [result, setResult] = useState<{ dataset: Dataset; report: ImportReport } | null>(null);

  const bySource = useMemo(() => {
    const out: Record<string, { edges: number; metres: number }> = {};
    for (let e = 0; e < net.m; e++) {
      const s = (out[net.source[e]] ??= { edges: 0, metres: 0 });
      s.edges++;
      s.metres += net.len[e];
    }
    return out;
  }, [net]);
  const total = Object.values(bySource).reduce((s, v) => s + v.metres, 0);
  const stairs = useMemo(() => { let n = 0; for (let e = 0; e < net.m; e++) if (net.flags[e] & 1) n++; return n; }, [net]);
  const buildings = useMemo(() => net.categories.filter((c) => c !== 'junction').length, [net]);

  const readFile = async (file: File | undefined) => {
    if (!file) return;
    setResult(null);
    setFailure(null);
    if (file.size > MAX_FILE_BYTES) { setFailure(`That file is ${(file.size / 1e6).toFixed(1)} MB. The limit is ${MAX_FILE_BYTES / 1e6} MB. Export a smaller area from OpenStreetMap.`); return; }
    setBusy(true);
    try {
      const text = await file.text();
      await new Promise((r) => setTimeout(r, 0)); // let the "Reading" state paint before the synchronous parse
      const name = title.trim() || file.name.replace(/\.[^.]+$/, '');
      const out = convertOsm(parseOsmText(text), { id: `import-${slug(file.name)}`, title: name });
      setResult(out);
      if (!title.trim()) setTitle(name);
    } catch (e) {
      setFailure(e instanceof Error ? e.message : 'The file could not be imported.');
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const r = result?.report;

  return (
    <div className="stack">
      <section aria-labelledby="data-h">
        <h2 id="data-h" className="h2">Map data</h2>
        {entries.length > 1 && (
          <div className="field">
            <label className="field-label" htmlFor="dataset">Dataset</label>
            <select id="dataset" className="input" value={currentId} onChange={(e) => onSelect(e.target.value)}>
              {entries.map((e) => <option key={e.id} value={e.id}>{e.title}{e.kind === 'imported' ? ' (imported, this session)' : ''}</option>)}
            </select>
          </div>
        )}
        <p className="data-title">{ds.title}</p>
        <p className={`note ${ds.provenance === 'simulated' ? 'note-warn' : ''}`}>
          <strong>{PROVENANCE_LABEL[ds.provenance] ?? ds.provenance}.</strong> {PROVENANCE_NOTE[ds.provenance] ?? ''}
        </p>
        {ds.description && ds.description !== PROVENANCE_NOTE[ds.provenance] && <p className="note">{ds.description}</p>}
        {ds.attribution && <p className="note">{ds.attribution}</p>}

        <dl className="facts">
          <div><dt>Buildings</dt><dd>{buildings}</dd></div>
          <div><dt>Path segments</dt><dd>{net.m} ({stairs} with stairs)</dd></div>
          <div><dt>Total path length</dt><dd>{fmtMetres(total)}</dd></div>
        </dl>

        <table className="table">
          <caption className="h3">Where the paths come from</caption>
          <thead><tr><th scope="col">Source</th><th scope="col" className="num">Segments</th><th scope="col" className="num">Share of length</th></tr></thead>
          <tbody>
            {SOURCE_ORDER.filter((k) => bySource[k]).map((k) => (
              <tr key={k}>
                <th scope="row"><svg width="38" height="10" aria-hidden="true" className="inline-line"><line x1="1" y1="5" x2="37" y2="5" className={`edge edge-${k} legend-line`} /></svg>{LINE_LABELS[k]}</th>
                <td className="num">{bySource[k].edges}</td>
                <td className="num">{fmtPercent(bySource[k].metres / total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!bySource.surveyed && <p className="note">No path in this dataset is surveyed, so no route is described as verified.</p>}
        <button type="button" className="btn btn-small btn-quiet" onClick={() => download(`${ds.id}.json`, JSON.stringify(ds))}>Download this dataset (JSON)</button>
      </section>

      <section aria-labelledby="import-h">
        <h2 id="import-h" className="h2">Import OpenStreetMap data</h2>
        <p className="note">Export an area from openstreetmap.org (Export, then Share), or run the Overpass query in the README, and choose the file here. It is converted in this browser and not uploaded anywhere. {OSM_ATTRIBUTION}.</p>
        <div className="field">
          <label className="field-label" htmlFor="osm-title">Name for this map</label>
          <input id="osm-title" className="input" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder="Gettysburg College (OSM)" />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="osm-file">OSM file (.osm or Overpass .json)</label>
          <input ref={fileRef} id="osm-file" className="input" type="file" accept=".osm,.xml,.json,application/xml,text/xml,application/json" disabled={busy} onChange={(e) => readFile(e.target.files?.[0])} />
        </div>
        {busy && <p className="note" role="status">Reading the file.</p>}
        {failure && <ErrorState title="That file could not be imported." detail={failure} />}

        {result && r && (
          <div className="banner" role="status">
            <p className="banner-title">Ready: {plural(r.nodesKept, 'node')}, {plural(r.edgesKept, 'path segment')}, {r.buildingsRoutable} of {plural(r.buildingsFound, 'named building')} routable.</p>
            <dl className="facts">
              <div><dt>Walkable ways used</dt><dd>{r.waysWalkable} of {r.waysTotal}</dd></div>
              <div><dt>Stairs</dt><dd>{r.stairEdges}</dd></div>
              <div><dt>Path length kept</dt><dd>{fmtMetres(r.totalWalkMetres)}</dd></div>
            </dl>
            {r.warnings.length > 0 && <ul>{r.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>}
            {r.buildingsUnsnapped.length > 0 && <p className="note">Not routable (too far from any path): {r.buildingsUnsnapped.join(', ')}.</p>}
            {r.buildingsOutsideMainComponent.length > 0 && <p className="note">Left out (disconnected from the main network): {r.buildingsOutsideMainComponent.join(', ')}.</p>}
            <div className="actions">
              <button type="button" className="btn" onClick={() => { onImport(result.dataset); setResult(null); }}>Use this map</button>
              <button type="button" className="btn btn-quiet" onClick={() => download(`${result.dataset.id}.json`, JSON.stringify(result.dataset))}>Download JSON</button>
            </div>
          </div>
        )}
      </section>

      <section aria-labelledby="priv-h">
        <h2 id="priv-h" className="h2">Privacy and limits</h2>
        <ul className="plain">
          <li>Classes, saved routes, closures and the walk log are stored in this browser only. There is no account and no server.</li>
          <li>Your location is read only when you press the location button, only to find the nearest building, and is never sent anywhere.</li>
          <li>Closures you mark are personal. They do not warn other people.</li>
          <li>Walking time uses the pace you set, and stairs count as twice as slow. The class-change crowd allowance is a model, not measured data.</li>
          <li>Routes and stair flags are not an accessibility audit. Check with the college for step-free access.</li>
        </ul>
      </section>
    </div>
  );
}

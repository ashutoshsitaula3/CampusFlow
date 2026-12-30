import { useCallback, useEffect, useRef, useState } from 'react';
import campusCsv from '../../../docs/data/campus.csv?raw';
import { buildNetwork, parseCampusCsv, type Network } from '../engine/network';
import type { Dataset } from '../engine/types';

export interface DatasetEntry { id: string; title: string; kind: 'builtin' | 'published' | 'imported'; file?: string; isDefault?: boolean }

export const SCHEMATIC_ID = 'gettysburg-schematic';
let schematicCache: Dataset | null = null;
const schematic = (): Dataset => (schematicCache ??= parseCampusCsv(campusCsv));

export type LoadState = { status: 'loading' } | { status: 'ready'; network: Network } | { status: 'error'; message: string };

/** Loads datasets: the built-in schematic, published JSON files listed in ./datasets/index.json, and in-memory imports. */
export function useDatasets(preferredId: string | null) {
  const [published, setPublished] = useState<DatasetEntry[]>([]);
  const [imported, setImported] = useState<Dataset[]>([]);
  const [selected, setSelected] = useState<string | null>(preferredId);
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [indexLoaded, setIndexLoaded] = useState(false);
  const cache = useRef(new Map<string, Network>());

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('./datasets/index.json');
        if (!res.ok) return;
        const body = (await res.json()) as { datasets?: { id: string; title: string; file: string; default?: boolean }[] };
        if (cancelled || !Array.isArray(body.datasets)) return;
        setPublished(body.datasets.filter((d) => d && typeof d.id === 'string' && typeof d.file === 'string').map((d) => ({ id: d.id, title: d.title ?? d.id, kind: 'published' as const, file: d.file, isDefault: !!d.default })));
      } catch { /* no published datasets: the built-in schematic is used */ } finally {
        if (!cancelled) setIndexLoaded(true);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const entries: DatasetEntry[] = [
    { id: SCHEMATIC_ID, title: schematic().title, kind: 'builtin' },
    ...published,
    ...imported.map((d) => ({ id: d.id, title: d.title, kind: 'imported' as const })),
  ];
  const fallback = published.find((p) => p.isDefault)?.id ?? SCHEMATIC_ID;
  // Until the list of published datasets is known, a stored choice or a published default cannot be resolved,
  // so wait rather than flash the wrong map. Picking the built-in schematic explicitly needs no wait.
  const settled = indexLoaded || selected === SCHEMATIC_ID || imported.some((d) => d.id === selected);
  const currentId = !settled ? '' : selected && entries.some((e) => e.id === selected) ? selected : fallback;

  useEffect(() => {
    let cancelled = false;
    if (!currentId) { setState({ status: 'loading' }); return; }
    const cached = cache.current.get(currentId);
    if (cached) { setState({ status: 'ready', network: cached }); return; }
    setState({ status: 'loading' });
    (async () => {
      try {
        let ds: Dataset | undefined;
        if (currentId === SCHEMATIC_ID) ds = schematic();
        else if (imported.some((d) => d.id === currentId)) ds = imported.find((d) => d.id === currentId);
        else {
          const entry = published.find((p) => p.id === currentId);
          if (!entry?.file) throw new Error('Dataset not found');
          const res = await fetch(`./datasets/${entry.file}`);
          if (!res.ok) throw new Error(`Could not download ${entry.file} (HTTP ${res.status})`);
          ds = (await res.json()) as Dataset;
        }
        if (!ds) throw new Error('Dataset not found');
        const network = buildNetwork(ds);
        cache.current.set(currentId, network);
        if (!cancelled) setState({ status: 'ready', network });
      } catch (e) {
        if (!cancelled) setState({ status: 'error', message: e instanceof Error ? e.message : String(e) });
      }
    })();
    return () => { cancelled = true; };
  }, [currentId, published, imported, attempt]);

  const addImported = useCallback((ds: Dataset) => {
    setImported((prev) => [...prev.filter((d) => d.id !== ds.id), ds]);
    cache.current.delete(ds.id);
    setSelected(ds.id);
  }, []);

  return { entries, currentId, select: setSelected, state, addImported, retry: () => setAttempt((a) => a + 1) };
}

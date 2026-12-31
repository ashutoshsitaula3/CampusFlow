import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { Network } from '../engine/network';
import type { MapOverlay } from '../state/types';
import { boundsOf, clamp, fitView, niceLength, panBy, placeLabels, screenToWorld, worldToScreen, zoomAt, type Bounds, type LabelBox, type View } from '../lib/viewport';
import { nearestEdge, pathPoints } from '../lib/geometry';
import { LINE_LABELS } from '../lib/legend';

export interface MapAction { label: string | ((node: number) => string); run: (node: number) => void }

export interface MapViewProps {
  net: Network;
  from: number | null;
  to: number | null;
  overlay: MapOverlay;
  closed: Set<number>;
  editClosures: boolean;
  onToggleClosure: (edge: number) => void;
  /** Buttons offered when a building is chosen on the map. */
  actions: MapAction[];
  userNode?: number | null;
}


function padBounds(b: Bounds, minExtent: number): Bounds {
  const w = b.maxX - b.minX, h = b.maxY - b.minY;
  const px = w < minExtent ? (minExtent - w) / 2 : 0, py = h < minExtent ? (minExtent - h) / 2 : 0;
  return { minX: b.minX - px, maxX: b.maxX + px, minY: b.minY - py, maxY: b.maxY + py };
}

const f = (n: number) => (Math.round(n * 10) / 10).toString();

export function MapView({ net, from, to, overlay, closed, editClosures, onToggleClosure, actions, userNode }: MapViewProps) {
  const uid = useId();
  const hostRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<View | null>(null);
  const [hoverEdge, setHoverEdge] = useState(-1);
  const [picked, setPicked] = useState<number | null>(null);
  const markerRefs = useRef(new Map<number, SVGGElement>());
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ sx: number; sy: number; moved: boolean; pinch: number | null } | null>(null);
  const viewRef = useRef<View | null>(null);
  viewRef.current = view;
  const sizeRef = useRef(size);
  sizeRef.current = size;

  // ---- measure the container
  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const fitAll = useCallback(() => {
    if (!size.w || !size.h) return;
    setView(fitView(padBounds(boundsOf(net.px, net.py), 60), size.w, size.h, 56));
  }, [net, size.w, size.h]);

  // initial fit and refit when the dataset changes
  const fittedFor = useRef<Network | null>(null);
  useEffect(() => {
    if (size.w && size.h && fittedFor.current !== net) { fittedFor.current = net; fitAll(); }
  }, [net, size.w, size.h, fitAll]);

  // fit to the overlay's nodes whenever its fitKey changes
  const lastFit = useRef('');
  useEffect(() => {
    if (!size.w || !size.h || overlay.fitKey === lastFit.current) return;
    lastFit.current = overlay.fitKey;
    if (!overlay.fitNodes.length) return;
    const xs = overlay.fitNodes.map((i) => net.px[i]), ys = overlay.fitNodes.map((i) => net.py[i]);
    // Leave room for the controls and labels: about a fifth of the smaller side, within sensible limits.
    const pad = size.w < 500 && overlay.fitKey.startsWith('meet-') ? 40 : clamp(Math.min(size.w, size.h) * 0.2, 70, 150);
    // Extra room on the right keeps routes and labels clear of the zoom buttons.
    setView(fitView(padBounds(boundsOf(xs, ys), 150), size.w, size.h, { left: pad, right: pad + 70, top: pad, bottom: pad }));
  }, [overlay.fitKey, overlay.fitNodes, net, size.w, size.h]);

  // ---- static linework, grouped by style so thousands of edges are a handful of DOM nodes
  const groups = useMemo(() => {
    const g: Record<string, string[]> = {};
    const stairs: string[] = [];
    for (let e = 0; e < net.m; e++) {
      const s = net.edgeShape[e];
      let d = `M${f(s[0])} ${f(s[1])}`;
      for (let k = 2; k < s.length; k += 2) d += `L${f(s[k])} ${f(s[k + 1])}`;
      (g[net.source[e]] ??= []).push(d);
      if (net.flags[e] & 1) stairs.push(d);
    }
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(g)) out[k] = v.join('');
    if (stairs.length) out.stairs = stairs.join('');
    return out;
  }, [net]);

  const buildings = useMemo(() => {
    const out: number[] = [];
    for (let i = 0; i < net.n; i++) if (net.categories[i] !== 'junction') out.push(i);
    return out;
  }, [net]);

  // ---- interactions
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      setView((v) => v && zoomAt(v, sizeRef.current.w, sizeRef.current.h, e.clientX - rect.left, e.clientY - rect.top, Math.exp(-dy * 0.0015)));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [view === null]);

  const zoomCenter = (factor: number) => setView((v) => v && zoomAt(v, size.w, size.h, size.w / 2, size.h / 2, factor));

  const onKeyDown = (e: React.KeyboardEvent) => {
    if ((e.target as Element).closest('.map-popover')) return;
    const step = 80;
    if (e.key === 'ArrowLeft') setView((v) => v && panBy(v, step, 0));
    else if (e.key === 'ArrowRight') setView((v) => v && panBy(v, -step, 0));
    else if (e.key === 'ArrowUp') setView((v) => v && panBy(v, 0, step));
    else if (e.key === 'ArrowDown') setView((v) => v && panBy(v, 0, -step));
    else if (e.key === '+' || e.key === '=') zoomCenter(1.4);
    else if (e.key === '-' || e.key === '_') zoomCenter(1 / 1.4);
    else if (e.key === '0') fitAll();
    else if (e.key === 'Escape') setPicked(null);
    else return;
    e.preventDefault();
  };

  const localPoint = (e: { clientX: number; clientY: number }) => {
    const r = hostRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 1) gesture.current = { sx: e.clientX, sy: e.clientY, moved: false, pinch: null };
    else if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      gesture.current = { sx: 0, sy: 0, moved: true, pinch: Math.hypot(a.x - b.x, a.y - b.y) };
    }
  };

  const pending = useRef(0);
  const onPointerMove = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) {
      if (editClosures && view) {
        const { x, y } = localPoint(e);
        cancelAnimationFrame(pending.current);
        pending.current = requestAnimationFrame(() => {
          const [wx, wy] = screenToWorld(view, size.w, size.h, x, y);
          setHoverEdge(nearestEdge(net, wx, wy, 14 / view.scale));
        });
      }
      return;
    }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (!g) return;
    if (pointers.current.size === 2 && g.pinch !== null) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const mid = localPoint({ clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 });
      const ratio = dist / g.pinch;
      g.pinch = dist;
      setView((v) => v && zoomAt(v, size.w, size.h, mid.x, mid.y, ratio));
      return;
    }
    if (pointers.current.size === 1) {
      if (!g.moved && Math.hypot(e.clientX - g.sx, e.clientY - g.sy) > 4) {
        g.moved = true;
        try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* not capturable */ }
      }
      if (g.moved) setView((v) => v && panBy(v, e.clientX - prev.x, e.clientY - prev.y));
    }
  };

  const endPointer = (e: React.PointerEvent) => {
    const g = gesture.current;
    pointers.current.delete(e.pointerId);
    if (pointers.current.size > 0) return;
    gesture.current = null;
    if (g && !g.moved && e.type === 'pointerup' && view) {
      const targetIsMarker = (e.target as Element).closest?.('[data-marker]');
      if (targetIsMarker) return;
      if (editClosures) {
        const { x, y } = localPoint(e);
        const [wx, wy] = screenToWorld(view, size.w, size.h, x, y);
        const edge = nearestEdge(net, wx, wy, 14 / view.scale);
        if (edge >= 0) onToggleClosure(edge);
      } else setPicked(null);
    }
  };

  const openMarker = (node: number) => setPicked((p) => (p === node ? null : node));

  // ---- render data in screen space
  const S = useCallback((x: number, y: number): [number, number] => (view ? worldToScreen(view, size.w, size.h, x, y) : [0, 0]), [view, size.w, size.h]);

  const routeSet = useMemo(() => new Set(overlay.routes.flatMap((r) => (r.role === 'primary' || r.role === 'errand' ? r.nodes : []))), [overlay.routes]);

  const labelShown = useMemo(() => {
    if (!view) return new Set<string>();
    const items: LabelBox[] = buildings.map((i) => {
      const [sx, sy] = worldToScreen(view, size.w, size.h, net.px[i], net.py[i]);
      const w = net.names[i].length * 6.6 + 12;
      const priority = i === to ? 100 : i === from ? 90 : overlay.markers.some((m) => m.node === i) ? 80 : routeSet.has(i) ? 50 : 10;
      return { id: String(i), x: sx - w / 2, y: sy + 11, w, h: 18, priority };
    }).filter((l) => l.x + l.w > -20 && l.x < size.w + 20 && l.y > -20 && l.y < size.h + 20);
    return placeLabels(items);
  }, [view, size.w, size.h, buildings, net, from, to, overlay.markers, routeSet]);

  if (!view) return <div ref={hostRef} className="map-host" aria-hidden="true" />;

  const transform = `translate(${size.w / 2} ${size.h / 2}) scale(${view.scale} ${-view.scale}) translate(${-view.cx} ${-view.cy})`;
  const lengthPx = niceLength(110 / view.scale);
  const barPx = lengthPx * view.scale;
  const unit = lengthPx >= 1000 ? `${lengthPx / 1000} km` : `${lengthPx} m`;
  const geo = net.dataset.metric === 'geo';
  const pickedPos = picked !== null ? S(net.px[picked], net.py[picked]) : null;
  const trace = overlay.trace;
  const toPath = (nodes: number[]) => {
    const pts = pathPoints(net, nodes);
    let d = '', len = 0, px = 0, py = 0;
    for (let k = 0; k < pts.length; k += 2) {
      const [sx, sy] = S(pts[k], pts[k + 1]);
      d += `${k === 0 ? 'M' : 'L'}${f(sx)} ${f(sy)}`;
      if (k) len += Math.hypot(sx - px, sy - py);
      px = sx; py = sy;
    }
    return { d, len };
  };
  const present = Object.keys(groups);

  return (
    <div
      ref={hostRef}
      className="map-host"
      role="region"
      aria-label="Campus map"
      aria-describedby={`${uid}-help`}
      tabIndex={0}
      onKeyDown={onKeyDown}
      data-editing={editClosures || undefined}
    >
      <p id={`${uid}-help`} className="sr-only">Arrow keys pan the map. Plus and minus zoom. Zero fits the whole campus. Tab moves through buildings; Enter chooses one.</p>
      <svg
        ref={svgRef}
        className="map-svg"
        width={size.w}
        height={size.h}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
        onPointerLeave={() => setHoverEdge(-1)}
      >
        <g transform={transform} className="linework">
          {groups.simulated && <path d={groups.simulated} className="edge edge-simulated" />}
          {groups.derived && <path d={groups.derived} className="edge edge-derived" />}
          {groups.osm && <path d={groups.osm} className="edge edge-osm" />}
          {groups.surveyed && <path d={groups.surveyed} className="edge edge-surveyed" />}
          {groups.stairs && <path d={groups.stairs} className="edge edge-stairs" />}
          {overlay.reach && <path d={overlay.reach.lines} className="edge reach-path" />}
          {[...closed].map((e) => {
            const s = net.edgeShape[e];
            let d = `M${f(s[0])} ${f(s[1])}`;
            for (let k = 2; k < s.length; k += 2) d += `L${f(s[k])} ${f(s[k + 1])}`;
            return <path key={e} d={d} className="edge edge-closed" />;
          })}
          {editClosures && hoverEdge >= 0 && (() => {
            const s = net.edgeShape[hoverEdge];
            let d = `M${f(s[0])} ${f(s[1])}`;
            for (let k = 2; k < s.length; k += 2) d += `L${f(s[k])} ${f(s[k + 1])}`;
            return <path d={d} className="edge edge-hover" />;
          })()}
        </g>

        {(net.n < 400 || view.scale > 1.2) && net.categories.map((c, i) => {
          if (c !== 'junction') return null;
          const [sx, sy] = S(net.px[i], net.py[i]);
          if (sx < -10 || sy < -10 || sx > size.w + 10 || sy > size.h + 10) return null;
          return <circle key={i} cx={sx} cy={sy} r={2.5} className="junction" />;
        })}

        {[...closed].map((e) => {
          const s = net.edgeShape[e], mid = s.length / 4 | 0;
          const [sx, sy] = S((s[2 * mid] + s[2 * Math.min(mid + 1, s.length / 2 - 1)]) / 2, (s[2 * mid + 1] + s[2 * Math.min(mid + 1, s.length / 2 - 1) + 1]) / 2);
          return (
            <g key={`x${e}`} className="closed-mark" aria-hidden="true">
              <circle cx={sx} cy={sy} r={9} />
              <path d={`M${f(sx - 3.5)} ${f(sy - 3.5)}L${f(sx + 3.5)} ${f(sy + 3.5)}M${f(sx + 3.5)} ${f(sy - 3.5)}L${f(sx - 3.5)} ${f(sy + 3.5)}`} />
            </g>
          );
        })}

        {trace && (() => {
          // Building squares are drawn on top, so circles around buildings are larger and read as halos.
          const ring = (n: number, small: number, big: number) => (net.categories[n] === 'junction' ? small : big);
          return (
            <g className="trace" aria-hidden="true">
              {trace.settledF.map((n, k) => { const [sx, sy] = S(net.px[n], net.py[n]); return <circle key={`sf${n}`} cx={sx} cy={sy} r={ring(n, 6.5, 14)} className="trace-settled" style={{ opacity: 0.3 + 0.7 * ((k + 1) / trace.settledF.length) }} />; })}
              {trace.settledB.map((n, k) => { const [sx, sy] = S(net.px[n], net.py[n]); return <circle key={`sb${n}`} cx={sx} cy={sy} r={ring(n, 6.5, 14)} className="trace-settled-back" style={{ opacity: 0.3 + 0.7 * ((k + 1) / trace.settledB.length) }} />; })}
              {trace.frontierF.map((n) => { const [sx, sy] = S(net.px[n], net.py[n]); return <circle key={`ff${n}`} cx={sx} cy={sy} r={ring(n, 9, 17)} className="trace-frontier" />; })}
              {trace.frontierB.map((n) => { const [sx, sy] = S(net.px[n], net.py[n]); return <circle key={`fb${n}`} cx={sx} cy={sy} r={ring(n, 9, 17)} className="trace-frontier-back" />; })}
              {trace.current !== null && (() => { const [sx, sy] = S(net.px[trace.current], net.py[trace.current]); return <circle cx={sx} cy={sy} r={ring(trace.current, 12, 20)} className="trace-current" />; })()}
            </g>
          );
        })()}

        {[...overlay.routes].sort((a, b) => (a.role === 'alt' ? -1 : 0) - (b.role === 'alt' ? -1 : 0)).map((r) => {
          const { d, len } = toPath(r.nodes);
          if (!d) return null;
          return (
            <g key={`${r.role}-${r.walker ?? ''}-${r.nodes.join('.')}`} className={`route route-${r.role}${r.walker == null ? '' : ' p'+r.walker}`} aria-hidden="true">
              <path d={d} className="route-casing" />
              <path d={d} className="route-line" style={{ ['--len' as string]: Math.ceil(len) }} />
            </g>
          );
        })}

        {buildings.map((i) => {
          const [sx, sy] = S(net.px[i], net.py[i]);
          if (sx < -30 || sy < -30 || sx > size.w + 30 || sy > size.h + 30) return null;
          const isFrom = i === from, isTo = i === to;
          const stop = overlay.markers.find((m) => m.node === i && m.kind === 'stop');
          const w = net.names[i].length * 6.6 + 12;
          const time = overlay.reach?.times[i];
          const meetClass = stop && overlay.fitKey.startsWith('meet-') ? stop.label === 'M' ? ' meeting-point' : ' person-marker p' + (Number(stop.label) - 1) : '';
          const eta = time == null || isFrom ? '' : !Number.isFinite(time) ? '–' : time > 99 ? '99+' : String(time);
          const kind = isTo ? 'to' : isFrom ? 'from' : stop ? 'stop' : 'plain';
          return (
            <g key={i}>
            {overlay.reach?.inside.has(i) && <circle cx={sx} cy={sy} r="15" className="reach-ring" />}
            <g
              data-marker={i}
              ref={(el) => { if (el) markerRefs.current.set(i, el); else markerRefs.current.delete(i); }}
              className={`building building-${kind}${meetClass}`}
              role="button"
              tabIndex={0}
              aria-label={`${net.names[i]}${eta ? time === Infinity ? ', no path' : ', ' + time + ' min' : ''}${isFrom ? ', start' : ''}${isTo ? ', destination' : ''}${stop ? `, stop ${stop.label}` : ''}. Press Enter for options.`}
              aria-expanded={picked === i}
              onClick={() => openMarker(i)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); openMarker(i); } }}
            >
              <rect x={sx - 9} y={sy - 9} width={18} height={18} rx={3} className="building-box" />
              <rect x={sx - 14} y={sy - 14} width={28} height={28} className="building-hit" />
            </g>
            <g className={`building building-${kind}${meetClass}`} aria-hidden="true" style={{ pointerEvents: 'none' }}>
              {eta && !isTo && <text x={sx} y={sy + 4} textAnchor="middle" className="reach-eta">{eta}</text>}
              {(isFrom || isTo || stop) && <text x={sx} y={sy + 4.5} textAnchor="middle" className="building-glyph" aria-hidden="true">{isFrom ? 'A' : isTo ? 'B' : stop!.label}</text>}
              {labelShown.has(String(i)) && <text x={sx} y={sy + 24} textAnchor="middle" aria-hidden="true" className={`building-label${isFrom || isTo ? ' is-strong' : ''}`} style={{ ['--w' as string]: `${w}px` }}>{net.names[i]}</text>}
            </g>
            </g>
          );
        })}

        {userNode != null && (() => { const [sx, sy] = S(net.px[userNode], net.py[userNode]); return <g aria-hidden="true"><circle cx={sx} cy={sy} r={16} className="user-halo" /><circle cx={sx} cy={sy} r={5} className="user-dot" /></g>; })()}
      </svg>

      <div className="neatline" aria-hidden="true" />

      <div className="map-controls">
        <button type="button" className="map-btn" aria-label="Zoom in" onClick={() => zoomCenter(1.4)}>+</button>
        <button type="button" className="map-btn" aria-label="Zoom out" onClick={() => zoomCenter(1 / 1.4)}>−</button>
        <button type="button" className="map-btn" aria-label="Fit whole campus" onClick={fitAll}>
          <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
        </button>
      </div>

      <div className="scalebar" aria-label={`Scale: ${unit}${geo ? '' : ', modelled distances'}`} role="img">
        <svg width={barPx + 24} height="30" aria-hidden="true">
          <g transform="translate(6 4)">
            <rect x="0" y="0" width={barPx / 2} height="6" className="sb-dark" />
            <rect x={barPx / 2} y="0" width={barPx / 2} height="6" className="sb-light" />
            <text x="0" y="22" className="sb-text">0</text>
            <text x={barPx} y="22" textAnchor="middle" className="sb-text">{unit}</text>
          </g>
        </svg>
        {!geo && <span className="sb-note">modelled</span>}
      </div>

      {geo && (
        <svg className="north" width="22" height="30" viewBox="0 0 22 30" role="img" aria-label="North is up">
          <path d="M11 3 L17 20 L11 16 L5 20 Z" className="north-arrow" />
          <text x="11" y="29" textAnchor="middle" className="sb-text">N</text>
        </svg>
      )}

      <details className="legend">
        <summary>Legend</summary>
        <ul>
          {(['surveyed', 'osm', 'derived', 'simulated', 'stairs'] as const).filter((k) => present.includes(k)).map((k) => (
            <li key={k}>
              <svg width="38" height="10" aria-hidden="true"><line x1="1" y1="5" x2="37" y2="5" className={`edge edge-${k} legend-line`} /></svg>
              <span>{LINE_LABELS[k]}</span>
            </li>
          ))}
          <li>
            <svg width="38" height="10" aria-hidden="true"><line x1="1" y1="5" x2="37" y2="5" className="edge edge-closed legend-line" /></svg>
            <span>{LINE_LABELS.closed}</span>
          </li>
        </ul>
        {overlay.reach && <p className="legend-note">Thick green lines show the walking range. Numbers are minutes from A. A solid pink route shows the current walk and a dashed pink route shows the original.</p>}
        <p className="legend-note">Solid lines come from surveyed or mapped data. Dashed lines are simulated, so treat their distances as estimates.</p>
      </details>

      {editClosures && <p className={overlay.reach ? 'map-banner reach-banner' : 'map-banner'} role="status">{overlay.reach ? `Simulation · ${overlay.reach.minutes} min` : 'Click a path to close or reopen it.'}</p>}

      {picked !== null && pickedPos && (
        <div
          className="map-popover"
          role="group"
          aria-label={`${net.names[picked]}: choose an action`}
          style={{ left: Math.min(Math.max(pickedPos[0], 90), size.w - 90), top: Math.max(6, Math.min(pickedPos[1] + 30, size.h - 80 - 50 * actions.length)), maxHeight: size.h - 12, overflowY: 'auto' }}
          onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setPicked(null); markerRefs.current.get(picked)?.focus(); } }}
        >
          <p className="popover-title">{net.names[picked]}</p>
          <div className="popover-actions">
            {actions.map((a, k) => {
              const label = typeof a.label === 'function' ? a.label(picked) : a.label;
              return <button key={k} type="button" className="btn btn-small" autoFocus={k === 0} onClick={() => { a.run(picked); setPicked(null); }}>{label}</button>;
            })}
          </div>
        </div>
      )}
    </div>
  );
}

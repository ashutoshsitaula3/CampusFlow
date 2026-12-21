import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { normalizeText } from '../lib/text';

export interface ComboItem { id: string; label: string; keywords?: string }

interface Props {
  label: string;
  items: ComboItem[];
  value: string | null;
  onChange: (id: string | null) => void;
  placeholder?: string;
  favorites?: Set<string>;
  onToggleFavorite?: (id: string) => void;
  trailing?: ReactNode;
  /** Visual marker shown before the field (start / destination). */
  marker?: 'from' | 'to';
  /** Offers a "none" choice when true. */
  allowNone?: string;
  inputId?: string;
}

const norm = normalizeText;

/** Lower is better; null means no match. */
export function rank(query: string, item: ComboItem): number | null {
  const q = norm(query);
  if (!q) return 0;
  const label = norm(item.label);
  if (label.startsWith(q)) return 0;
  if (label.split(' ').some((w) => w.startsWith(q))) return 1;
  if (label.includes(q)) return 2;
  const kw = norm(item.keywords ?? '');
  if (kw && kw.split(' ').some((w) => w.startsWith(q))) return 3;
  // every query word is the start of some label word: "sci cen" finds "Science Center"
  const qs = q.split(' ');
  if (qs.length > 1 && qs.every((w) => label.split(' ').some((lw) => lw.startsWith(w)))) return 1;
  return null;
}

export function Combobox({ label, items, value, onChange, placeholder, favorites, onToggleFavorite, trailing, marker, allowNone, inputId }: Props) {
  const uid = useId();
  const listId = `${uid}-list`;
  const id = inputId ?? `${uid}-input`;
  const selected = items.find((i) => i.id === value) ?? null;
  const [text, setText] = useState(selected?.label ?? '');
  const [open, setOpen] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { setText(selected?.label ?? ''); setDirty(false); }, [selected?.label, value]);

  const results = useMemo(() => {
    const q = dirty ? text : '';
    const ranked = items
      .map((item) => ({ item, r: rank(q, item) }))
      .filter((x): x is { item: ComboItem; r: number } => x.r !== null)
      .sort((a, b) => a.r - b.r || Number(favorites?.has(b.item.id) ?? false) - Number(favorites?.has(a.item.id) ?? false) || a.item.label.localeCompare(b.item.label))
      .map((x) => x.item);
    const list = ranked.slice(0, 8);
    return allowNone && !dirty ? [{ id: '', label: allowNone } as ComboItem, ...list] : list;
  }, [items, text, dirty, favorites, allowNone]);

  useEffect(() => { setActive(0); }, [text, open]);

  const choose = (item: ComboItem | undefined) => {
    if (!item) return;
    onChange(item.id === '' ? null : item.id);
    setText(item.id === '' ? '' : item.label);
    setDirty(false);
    setOpen(false);
  };

  const revert = () => { setText(selected?.label ?? ''); setDirty(false); setOpen(false); };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (!open) setOpen(true); else setActive((a) => Math.min(results.length - 1, a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (!open) setOpen(true); else setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === 'Enter') { if (open && results[active]) { e.preventDefault(); choose(results[active]); } }
    else if (e.key === 'Escape') { if (open) { e.preventDefault(); revert(); } }
  };

  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>
        {marker && <span className={`dot dot-${marker}`} aria-hidden="true" />}
        {label}
      </label>
      <div className="combo">
        <input
          ref={inputRef}
          id={id}
          className="input"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={open && results[active] ? `${listId}-${active}` : undefined}
          autoComplete="off"
          spellCheck={false}
          placeholder={placeholder}
          value={text}
          onFocus={(e) => { e.currentTarget.select(); setOpen(true); }}
          onBlur={() => {
            if (dirty) {
              const exact = items.find((i) => norm(i.label) === norm(text));
              if (exact) choose(exact); else revert();
            } else setOpen(false);
          }}
          onChange={(e) => { setText(e.target.value); setDirty(true); setOpen(true); }}
          onKeyDown={onKeyDown}
        />
        {onToggleFavorite && (
          <button
            type="button"
            className="icon-btn"
            aria-pressed={!!selected && !!favorites?.has(selected.id)}
            aria-label={selected ? `Favorite ${selected.label}` : `Favorite (choose a building first)`}
            disabled={!selected}
            onClick={() => selected && onToggleFavorite(selected.id)}
          >
            <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M10 2.5l2.2 4.8 5.3.6-3.9 3.6 1.1 5.2L10 14l-4.7 2.7 1.1-5.2L2.5 7.9l5.3-.6z" fill={selected && favorites?.has(selected.id) ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" /></svg>
          </button>
        )}
        {trailing}
        {open && (
          <ul id={listId} role="listbox" aria-label={`${label} suggestions`} className="listbox">
            {results.length === 0 && <li className="listbox-empty" role="presentation">No building matches “{text}”. Try part of its name.</li>}
            {results.map((item, i) => (
              <li
                key={item.id || 'none'}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={item.id === (value ?? '')}
                className={`option${i === active ? ' is-active' : ''}`}
                onMouseDown={(e) => { e.preventDefault(); choose(item); }}
                onMouseMove={() => setActive(i)}
              >
                <span>{item.label}</span>
                {favorites?.has(item.id) && <span className="option-star" aria-label="favorite">★</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

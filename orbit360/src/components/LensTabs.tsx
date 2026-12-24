'use client';

import { useId, useState } from 'react';

export type Lens = { key: string; label: string; html: string };

/** The article's 360° view: one panel at a time, with proper tab semantics and arrow-key movement. */
export function LensTabs({ title, lenses }: { title: string; lenses: Lens[] }) {
  const [active, setActive] = useState(0);
  const id = useId();
  if (lenses.length === 0) return null;
  const move = (i: number) => {
    const n = (i + lenses.length) % lenses.length;
    setActive(n);
    document.getElementById(`${id}-t${n}`)?.focus();
  };
  return (
    <section className="panel" aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`}>{title}</h2>
      <div className="lens-tabs" role="tablist" aria-labelledby={`${id}-h`}>
        {lenses.map((l, i) => (
          <button
            key={l.key}
            id={`${id}-t${i}`}
            role="tab"
            type="button"
            aria-selected={i === active}
            aria-controls={`${id}-p${i}`}
            tabIndex={i === active ? 0 : -1}
            onClick={() => setActive(i)}
            onKeyDown={e => {
              if (e.key === 'ArrowRight') { e.preventDefault(); move(active + 1); }
              if (e.key === 'ArrowLeft') { e.preventDefault(); move(active - 1); }
            }}
          >
            {l.label}
          </button>
        ))}
      </div>
      {lenses.map((l, i) => (
        <div
          key={l.key}
          id={`${id}-p${i}`}
          role="tabpanel"
          aria-labelledby={`${id}-t${i}`}
          hidden={i !== active}
          className="prose"
          dangerouslySetInnerHTML={{ __html: l.html }}
        />
      ))}
    </section>
  );
}

'use client';

// "Map of the Month": one world map and one map of India with the places in the news. The AI picks the places from the
// articles of the month; the admin corrects, unticks or adds places, looks at both maps and saves the ticked ones.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Eye, Loader2, Plus, RefreshCw, Save, X } from 'lucide-react';
import { notify } from '@/utils/notify';

type Side = 'WORLD' | 'INDIA';
interface Raw { map: Side; kind: string; name: string; name_hi: string; note: string; note_hi: string; lat: number | string; lon: number | string }
interface Place extends Raw { key: number; on: boolean }
type Call = (path: string, init?: { method?: string; json?: unknown }) => Promise<{ success: boolean; error?: string; data?: unknown }>;

const HINDI = /[\u0900-\u097F]/;
const MAX = 15;
const SIDES: [Side, string][] = [['WORLD', 'World map'], ['INDIA', 'India map']];
const KINDS: [string, string][] = [['PLACE', 'Place'], ['ROUTE', 'Sea route'], ['PARK', 'Protected area'], ['RIVER', 'River'], ['CONFLICT', 'Conflict zone']];
const BTN = 'inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold disabled:opacity-50 cursor-pointer disabled:cursor-default';
const PLAIN = 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200';
const ICON = 'p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer disabled:cursor-default';
const FIELD = 'w-full min-w-0 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-xs p-2';
const number = (v: number | string) => String(v).trim() !== '' && Number.isFinite(Number(v));
const complete = (p: Raw) => p.name.trim() && p.note.trim() && HINDI.test(p.name_hi) && HINDI.test(p.note_hi) && number(p.lat) && number(p.lon);

export default function MonthMap({ id, title, call, onClose }: { id: string; title: string; call: Call; onClose: () => void }) {
  const [version, setVersion] = useState<string | null>(null);
  const [places, setPlaces] = useState<Place[]>([]);
  const [busy, setBusy] = useState<'' | 'choosing' | 'drawing' | 'saving'>('');
  const [error, setError] = useState('');
  const [images, setImages] = useState<Partial<Record<Side, string>> | null>(null);
  const [changed, setChanged] = useState(false);
  const nextKey = useRef(0);
  const gone = useRef(false);
  const path = `/${encodeURIComponent(id)}/map`;

  const show = useCallback((list: Raw[]) => { setImages(null); setPlaces(list.map(p => ({ ...p, key: nextKey.current++, on: true }))); }, []);
  const choose = useCallback(async () => {
    setError(''); setBusy('choosing');
    const r = await call(`${path}/suggest`, { method: 'POST' });
    if (gone.current) return;
    setBusy('');
    if (r.success) { show(r.data as Raw[]); setChanged(true); } else setError(r.error || 'The places could not be chosen.');
  }, [call, path, show]);

  useEffect(() => {
    gone.current = false;
    call(path).then(r => {
      if (gone.current) return;
      if (!r.success) { setError(r.error || 'The map could not be loaded.'); return; }
      const d = r.data as { version: string; places: Raw[] };
      setVersion(d.version);
      if (d.places.length) show(d.places); else choose();
    });
    return () => { gone.current = true; };
  }, [call, path, show, choose]);

  const chosen = SIDES.flatMap(([side]) => places.filter(p => p.on && p.map === side));
  const bad = chosen.filter(p => !complete(p)).length, many = SIDES.some(([side]) => chosen.filter(p => p.map === side).length > MAX);
  const edit = (key: number, d: Partial<Place>) => { setChanged(true); setImages(null); setPlaces(old => old.map(p => (p.key === key ? { ...p, ...d } : p))); };
  const swap = (a: number, b: number) => { setChanged(true); setImages(null); setPlaces(old => { const l = [...old], i = l.findIndex(p => p.key === a), j = l.findIndex(p => p.key === b); [l[i], l[j]] = [l[j], l[i]]; return l; }); };
  const add = (map: Side) => { setChanged(true); setPlaces(old => [...old, { key: nextKey.current++, on: true, map, kind: 'PLACE', name: '', name_hi: '', note: '', note_hi: '', lat: '', lon: '' }]); };
  const body = () => chosen.map(({ map, kind, name, name_hi, note, note_hi, lat, lon }) => ({ map, kind, name, name_hi, note, note_hi, lat: Number(lat), lon: Number(lon) }));
  const draw = async () => {
    setBusy('drawing');
    const r = await call(`${path}/preview`, { method: 'POST', json: { places: body() } });
    if (gone.current) return;
    setBusy('');
    if (r.success) setImages(r.data as Partial<Record<Side, string>>); else notify(r.error || 'The maps could not be drawn.');
  };
  const save = async () => {
    if (!chosen.length && !confirm('Nothing is ticked. Take the maps out of the magazine?')) return;
    setBusy('saving');
    const r = await call(path, { method: 'POST', json: { version, places: body() } });
    if (gone.current) return;
    setBusy('');
    if (!r.success) { notify(r.error || 'The maps could not be saved.'); return; }
    notify(chosen.length ? 'Map of the Month saved. The PDFs are being made again with it; a PDF you uploaded yourself stays as it is.' : 'The maps are taken out. The PDFs are being made again.');
    onClose();
  };
  const close = () => { if (busy === 'saving') return; if (!changed || confirm('Close without saving the maps?')) onClose(); };
  const again = () => { if (!places.length || confirm('Choose all the places again? What is shown here will be replaced. Saved maps stay in the magazine until you save again.')) choose(); };

  return (
    <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-2 sm:p-6" onKeyDown={e => { if (e.key === 'Escape') close(); }}>
      <div role="dialog" aria-modal="true" aria-label={`Map of the Month for ${title}`} className="bg-white dark:bg-slate-900 rounded-2xl w-full max-w-6xl max-h-full flex flex-col">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-black text-slate-900 dark:text-white break-words">Map of the Month: {title}</h3>
            <p className="text-xs text-slate-500 mt-1">Places in the news of this month, chosen by AI from the articles. Their positions come from Wikipedia. Read and correct them, untick those you do not want, and look at the maps before you save. North and east are plain numbers; south and west have a minus sign.</p>
          </div>
          <button autoFocus onClick={close} aria-label="Close" className={`${BTN} text-slate-600 dark:text-slate-300`}><X size={16} /></button>
        </div>

        <div className="overflow-y-auto flex-1 min-h-40 p-4 space-y-6">
          {error && <p className="text-sm text-red-600">{error}</p>}
          {version === null && !error && <p className="text-center text-sm text-slate-500"><Loader2 className="inline animate-spin mr-2" size={16} />Loading…</p>}
          {busy === 'choosing' && <p className="text-center text-sm text-slate-500"><Loader2 className="inline animate-spin mr-2" size={16} />Choosing places from the articles of this month…</p>}
          {version !== null && busy !== 'choosing' && SIDES.map(([side, name]) => {
            const own = places.filter(p => p.map === side);
            return (
              <section key={side}>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <h4 className="text-sm font-black text-slate-900 dark:text-white">{name}</h4>
                  <button disabled={!!busy} onClick={() => add(side)} className={`${BTN} ${PLAIN}`}><Plus size={13} /> Add a place</button>
                </div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {images?.[side] && <img src={images[side]} alt={`${name} with ${own.filter(p => p.on).length} numbered places`} className="block mx-auto max-h-[70vh] w-auto max-w-full rounded-lg mb-3" />}
                {!own.length && <p className="text-xs text-slate-500">No places for this map.</p>}
                <ul className="divide-y divide-slate-200 dark:divide-slate-800">
                  {own.map((p, i) => (
                    <li key={p.key} className={`py-3 flex items-start gap-2 ${p.on ? '' : 'opacity-60'}`}>
                      <label className="flex items-center gap-1.5 pt-2 w-10 shrink-0 text-xs font-bold text-slate-600 dark:text-slate-300">
                        <input type="checkbox" checked={p.on} onChange={() => edit(p.key, { on: !p.on })} aria-label={`Print ${p.name || 'this place'}`} className="w-4 h-4" />
                        {p.on ? own.slice(0, i + 1).filter(x => x.on).length : ''}
                      </label>
                      <div className="flex-1 min-w-0 grid gap-2 grid-cols-2 lg:grid-cols-[1fr_1fr_9rem_6rem_6rem]">
                        <input value={p.name} maxLength={80} placeholder="Name" aria-label="Name in English" onChange={e => edit(p.key, { name: e.target.value })} className={`${FIELD} font-bold`} />
                        <input value={p.name_hi} maxLength={80} lang="hi" placeholder="Name in Hindi" aria-label="Name in Hindi" onChange={e => edit(p.key, { name_hi: e.target.value })} className={`${FIELD} font-bold`} />
                        <select value={p.kind} aria-label="Kind of place" onChange={e => edit(p.key, { kind: e.target.value })} className={`${FIELD} col-span-2 lg:col-span-1`}>{KINDS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select>
                        <input value={p.lat} inputMode="text" placeholder="Latitude" aria-label="Latitude" onChange={e => edit(p.key, { lat: e.target.value })} className={FIELD} />
                        <input value={p.lon} inputMode="text" placeholder="Longitude" aria-label="Longitude" onChange={e => edit(p.key, { lon: e.target.value })} className={FIELD} />
                        <div className="col-span-2 lg:col-span-5 grid gap-2 lg:grid-cols-2">
                          <textarea rows={2} maxLength={220} value={p.note} placeholder="Why it was in the news" aria-label={`Why ${p.name || 'it'} was in the news, in English`} onChange={e => edit(p.key, { note: e.target.value })} className={FIELD} />
                          <textarea rows={2} maxLength={220} lang="hi" value={p.note_hi} placeholder="The same in Hindi" aria-label={`Why ${p.name || 'it'} was in the news, in Hindi`} onChange={e => edit(p.key, { note_hi: e.target.value })} className={FIELD} />
                        </div>
                      </div>
                      <div className="flex flex-col shrink-0">
                        <button disabled={!i} onClick={() => swap(p.key, own[i - 1].key)} aria-label={`Move ${p.name || 'this place'} up`} className={ICON}><ArrowUp size={14} /></button>
                        <button disabled={i === own.length - 1} onClick={() => swap(p.key, own[i + 1].key)} aria-label={`Move ${p.name || 'this place'} down`} className={ICON}><ArrowDown size={14} /></button>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>

        {version !== null && busy !== 'choosing' && (
          <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-end gap-2">
            <span className={`text-xs mr-auto ${many || bad ? 'text-red-600' : 'text-slate-500'}`}>
              {chosen.length} ticked{many ? `. The most is ${MAX} for each map.` : bad ? `. Something is missing in ${bad}: both languages and the position are needed.` : ''}
            </span>
            <button disabled={!!busy} onClick={again} className={`${BTN} ${PLAIN}`}><RefreshCw size={13} /> Choose again</button>
            <button disabled={!!busy || !chosen.length || many || !!bad} onClick={draw} className={`${BTN} ${PLAIN}`}>{busy === 'drawing' ? <Loader2 size={13} className="animate-spin" /> : <Eye size={13} />} Show the maps</button>
            <button disabled={!!busy || !changed || many || !!bad} onClick={save} className={`${BTN} bg-emerald-600 hover:bg-emerald-700 text-white`}>{busy === 'saving' ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} Save the maps</button>
          </div>
        )}
      </div>
    </div>
  );
}

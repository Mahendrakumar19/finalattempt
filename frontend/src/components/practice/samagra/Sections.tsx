'use client';

// PYQ Samagra: the year papers, the topic trend table and the most asked micro-topics.
import { Fragment, useState } from 'react';
import Link from 'next/link';
import { BookOpen, ChevronDown, ChevronRight, Clock, Flame, Loader2, Play, Target } from 'lucide-react';
import { Hot, Lang, Named, Overview, Paper, Text, nameOf, paperMinutes, samagraPath } from './shared';

const card = 'bg-[var(--card-bg)] border border-[var(--card-border)] rounded-2xl';

export function YearPapers({ papers, t, starting, onTake }: {
  papers: Paper[]; t: Text; starting: string | null;
  onTake: (p: Paper) => void;
}) {
  const byExam = new Map<string, Paper[]>();
  for (const p of papers) byExam.set(p.exam, [...(byExam.get(p.exam) || []), p]);
  return (
    <div className="space-y-6">
      <p className="text-sm text-slate-500">{t.papersLead}</p>
      {[...byExam.entries()].map(([exam, list]) => (
        <section key={exam} className="space-y-3">
          <h3 className="text-sm font-black uppercase tracking-wider text-[var(--text-color)]">{exam}</h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {list.map(p => {
              const key = `${p.exam}|${p.year}`;
              return (
                <div key={key} className={`${card} p-5 flex flex-col gap-4 relative overflow-hidden`}>
                  <span aria-hidden className="absolute -right-3 -top-5 text-7xl font-heading font-black text-amber-500/10 select-none tabular-nums">{p.year}</span>
                  <div className="relative">
                    <p className="text-xs font-bold text-slate-500">{p.exam} Prelims</p>
                    <p className="text-2xl font-heading font-black text-[var(--text-color)] tabular-nums">{p.year}</p>
                    <p className="text-xs text-slate-500 mt-1 flex items-center gap-3 tabular-nums">
                      <span className="inline-flex items-center gap-1"><BookOpen className="w-3.5 h-3.5" />{p.count} {t.questions}</span>
                      <span className="inline-flex items-center gap-1"><Clock className="w-3.5 h-3.5" />{paperMinutes(p.exam, p.count)} {t.minutes}</span>
                    </p>
                  </div>
                  <div className="relative flex gap-2 mt-auto">
                    <button type="button" disabled={!!starting} onClick={() => onTake(p)} className="flex-1 whitespace-nowrap inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-black cursor-pointer disabled:opacity-60">
                      {starting === key ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}{t.take}
                    </button>
                    {/* A real link to the year's own page, so search engines find every paper */}
                    <Link href={samagraPath(p.exam, p.year)} className="flex-1 whitespace-nowrap inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--card-border)] text-[var(--text-color)] text-xs font-bold hover:border-amber-500">{t.read}</Link>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

export function TopicTrends({ data, years, lang, t, onOpen }: {
  data: Overview; years: number[]; lang: Lang; t: Text; onOpen: (year: number | null, node: Named) => void;
}) {
  const name = nameOf(lang);
  const [openSubject, setOpenSubject] = useState<string | null>(null);
  const max = Math.max(1, ...data.subjects.flatMap(s => years.map(y => s.byYear[y] || 0)));
  const cell = (n: number, onClick: () => void, strong = false) => (
    <td className="p-0.5">
      {n > 0 ? (
        <button type="button" onClick={onClick} className={`w-full min-w-10 py-2 rounded-lg text-xs tabular-nums cursor-pointer hover:ring-2 hover:ring-amber-500 ${strong ? 'font-black' : 'font-bold'}`}
          style={{ backgroundColor: `rgba(245, 158, 11, ${0.1 + 0.65 * Math.min(1, n / max)})`, color: 'var(--text-color)' }}>{n}</button>
      ) : <span className="block text-center text-xs text-slate-300">·</span>}
    </td>
  );
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500 max-w-3xl">{t.trendsLead}</p>
        <div className="flex items-center gap-2 text-[11px] text-slate-500">
          {t.less}
          {[0.1, 0.3, 0.5, 0.75].map(a => <span key={a} className="w-5 h-3 rounded" style={{ backgroundColor: `rgba(245, 158, 11, ${a})` }} />)}
          {t.more}
        </div>
      </div>
      <div className={`${card} p-4 overflow-x-auto`}>
        <table className="w-full text-sm border-separate border-spacing-0">
          <thead>
            <tr className="text-xs text-slate-500">
              <th className="text-left font-bold py-2 pr-3 sticky left-0 bg-[var(--card-bg)] min-w-44">{t.subject}</th>
              {years.map(y => <th key={y} className="font-bold px-1 tabular-nums">{y}</th>)}
              <th className="font-black px-1 text-[var(--text-color)]">{t.total}</th>
            </tr>
          </thead>
          <tbody>
            {data.subjects.map(s => (
              <Fragment key={s.id}>
                <tr>
                  <td className="py-1 pr-3 sticky left-0 bg-[var(--card-bg)] border-t border-[var(--card-border)]">
                    <button type="button" onClick={() => setOpenSubject(o => (o === s.id ? null : s.id))} className="inline-flex items-center gap-1 font-bold text-[var(--text-color)] cursor-pointer text-left">
                      {openSubject === s.id ? <ChevronDown className="w-4 h-4 shrink-0 text-amber-500" /> : <ChevronRight className="w-4 h-4 shrink-0" />}{name(s)}
                    </button>
                  </td>
                  {years.map(y => <Fragment key={y}>{cell(s.byYear[y] || 0, () => onOpen(y, s))}</Fragment>)}
                  {cell(s.total, () => onOpen(null, s), true)}
                </tr>
                {openSubject === s.id && s.topics.map(tp => (
                  <tr key={tp.id}>
                    <td className="py-1 pr-3 pl-7 text-xs text-[var(--text-color)] sticky left-0 bg-[var(--card-bg)]">{name(tp)}</td>
                    {years.map(y => <Fragment key={y}>{cell(tp.byYear[y] || 0, () => onOpen(y, tp))}</Fragment>)}
                    {cell(tp.total, () => onOpen(null, tp), true)}
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function MostAsked({ hot, years, lang, t, onRead, onPractise }: {
  hot: Hot[]; years: number[]; lang: Lang; t: Text; onRead: (n: Named) => void; onPractise: (n: Named) => void;
}) {
  const name = nameOf(lang);
  const span = [...years].sort((a, b) => a - b);
  const peak = Math.max(1, ...hot.flatMap(h => Object.values(h.byYear)));
  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-500 max-w-3xl">{t.hotLead}</p>
      <ol className="grid md:grid-cols-2 gap-4">
        {hot.map((h, i) => (
          <li key={h.id} className={`${card} p-5 space-y-4`}>
            <div className="flex gap-3">
              <span className={`shrink-0 w-9 h-9 rounded-xl grid place-items-center text-sm font-black tabular-nums ${i < 3 ? 'bg-amber-500 text-slate-950' : 'bg-slate-500/10 text-slate-500'}`}>
                {i < 3 ? <Flame className="w-4 h-4" /> : i + 1}
              </span>
              <div className="min-w-0">
                <p className="font-bold text-[var(--text-color)] leading-snug">{name(h)}</p>
                {h.topic && <p className="text-xs text-slate-500">{name(h.topic)}</p>}
              </div>
              <span className="ml-auto text-right shrink-0">
                <span className="block text-lg font-heading font-black text-[var(--text-color)] tabular-nums">{h.total}</span>
                <span className="block text-[10px] text-slate-500 uppercase tracking-wider">{t.questions}</span>
              </span>
            </div>
            {/* One bar per paper year, oldest on the left */}
            <div className="flex items-end gap-1 h-12" aria-label={t.askedIn(h.years, span.length)}>
              {span.map(y => {
                const n = h.byYear[y] || 0;
                return (
                  <div key={y} className="flex-1 h-full flex flex-col justify-end" title={`${y}: ${n}`}>
                    <div className={`w-full rounded-sm ${n ? 'bg-amber-500' : 'bg-slate-500/10'}`} style={{ height: n ? `${20 + 80 * (n / peak)}%` : '3px' }} />
                  </div>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-500">{t.askedIn(h.years, span.length)} · {span[0]}–{span[span.length - 1]}</span>
              <span className="flex gap-2">
                <button type="button" onClick={() => onRead(h)} className="px-3 py-1.5 rounded-lg border border-[var(--card-border)] text-xs font-bold text-[var(--text-color)] hover:border-amber-500 cursor-pointer">{t.read}</button>
                <button type="button" onClick={() => onPractise(h)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 text-xs font-black cursor-pointer"><Target className="w-3.5 h-3.5" />{t.practise}</button>
              </span>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

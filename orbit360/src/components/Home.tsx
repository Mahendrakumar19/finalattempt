import Link from 'next/link';
import { dict, formatDate, href, type Exam, type Lang } from '@/lib/i18n';
import type { Card, Day } from '@/lib/api';
import { Tags } from '@/components/Cards';

// Colours of the sections on the home page orbit, its legend and the cards' top edge
export const SECTION_COLOUR: Record<string, string> = {
  NATIONAL: '#FBB12E', INTERNATIONAL: '#5B9BFF', STATE: '#F07A5A', EDITORIAL: '#B58CFF', PLACES: '#3CC29A', ALSO: '#A9B0C6',
};
const ORDER = ['NATIONAL', 'INTERNATIONAL', 'STATE', 'EDITORIAL', 'PLACES', 'ALSO'];
const colour = (section: string) => SECTION_COLOUR[section] || '#A9B0C6';
const minutesOf = (c: Card) => Number(String(c.readingTime || '').match(/\d+/)?.[0] || 0);
const plain = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const picOf = (c: Card) => (c.imageUrl && /^https?:\/\//.test(c.imageUrl) ? c.imageUrl : null);

/** Stories in the order the home page shows them: high priority first, otherwise as the editors placed them. */
export function ranked(cards: Card[]): Card[] {
  const rank = (c: Card) => (c.importance === 'HIGH' ? 0 : c.importance === 'MEDIUM' ? 1 : 2);
  return cards.map((c, i) => ({ c, i })).sort((a, b) => rank(a.c) - rank(b.c) || a.i - b.i).map(x => x.c);
}

function sectionCounts(cards: Card[]) {
  const m = new Map<string, number>();
  for (const c of cards) m.set(c.section, (m.get(c.section) || 0) + 1);
  return [...m.entries()].sort((a, b) => (ORDER.indexOf(a[0]) >>> 0) - (ORDER.indexOf(b[0]) >>> 0));
}

/** Each story of the day is a dot on one of two orbits, coloured by its section. */
function OrbitChart({ lang, cards }: { lang: Lang; cards: Card[] }) {
  const t = dict(lang);
  const counts = sectionCounts(cards);
  // Dots go round in section order so each section forms one arc of colour
  const dots = counts.flatMap(([s, n]) => Array.from({ length: n }, () => s));
  const C = 130;
  const point = (i: number, n: number) => {
    // Up to 18 dots share the tilted orbit, so each section reads as one arc of colour; any more go on the inner ring
    const outer = i < 18;
    const k = outer ? i : i - 18, m = outer ? Math.min(n, 18) : n - 18;
    const a = ((k / m) * 2 - 0.5) * Math.PI;
    const rx = outer ? 112 : 74, ry = outer ? 46 : 74, tilt = outer ? (-22 * Math.PI) / 180 : 0;
    const x = rx * Math.cos(a), y = ry * Math.sin(a);
    return { x: C + x * Math.cos(tilt) - y * Math.sin(tilt), y: C + x * Math.sin(tilt) + y * Math.cos(tilt) };
  };
  const label = t.orbitLabel(counts.map(([s, n]) => `${t.sections[s] || s} ${n}`).join(', '));
  return (
    <figure className="orbit-fig">
      <svg viewBox="0 0 260 260" width="260" height="260" role="img" aria-label={label}>
        <circle cx={C} cy={C} r="74" fill="none" stroke="#2B3D6E" strokeWidth="1.5" />
        <ellipse cx={C} cy={C} rx="112" ry="46" fill="none" stroke="#3A4A80" strokeWidth="1.5" transform={`rotate(-22 ${C} ${C})`} />
        <circle cx={C} cy={C} r="40" fill="#15234D" />
        <text x={C} y={C + 4} textAnchor="middle" className="orbit-n">{cards.length}</text>
        <text x={C} y={C + 22} textAnchor="middle" className="orbit-sub">{t.statStories}</text>
        <g className="orbit-dots">
        {dots.map((s, i) => {
          const p = point(i, dots.length);
          return <circle key={i} cx={p.x.toFixed(1)} cy={p.y.toFixed(1)} r="7" fill={colour(s)} stroke="#0C1E3B" strokeWidth="2.5" />;
        })}
        </g>
      </svg>
      <figcaption className="legend">
        {counts.map(([s, n]) => (
          <span key={s}><i style={{ background: colour(s) }} />{t.sections[s] || s} <b>{n}</b></span>
        ))}
      </figcaption>
    </figure>
  );
}

/** The navy band at the top: the edition, three numbers and the orbit of today's sections. */
export function TodayBand({ lang, day, exam }: { lang: Lang; day: Day; exam?: Exam }) {
  const t = dict(lang);
  const minutes = day.articles.reduce((n, c) => n + minutesOf(c), 0);
  const high = day.articles.filter(c => c.importance === 'HIGH').length;
  return (
    <section className="today" aria-labelledby="today">
      <div className="today-text">
        <small>{t.latestEdition} · {formatDate(lang, day.date, true)}</small>
        <h1 id="today">{t.editionHeadline(day.count)}</h1>
        {day.summary && <p className="today-sum">{plain(day.summary)}</p>}
        <dl className="stats" aria-label={t.atGlance}>
          <div><dt>{t.statStories}</dt><dd>{day.articles.length}</dd></div>
          {minutes > 0 && <div><dt>{t.statMinutes}</dt><dd>{minutes}</dd></div>}
          {high > 0 && <div><dt>{t.statHigh}</dt><dd>{high}</dd></div>}
        </dl>
        <div className="actions">
          <Link className="btn" href={href(lang, `/daily/${day.date}`, exam)}>{t.startReading}</Link>
          <Link className="btn ghost-dark" href={href(lang, '/quiz')}>{t.quizTitle}</Link>
        </div>
      </div>
      {day.articles.length > 0 && <OrbitChart lang={lang} cards={day.articles} />}
    </section>
  );
}

function Pic({ card, w, h, eager = false }: { card: Card; w: number; h: number; eager?: boolean }) {
  const pic = picOf(card);
  if (!pic) return <div className="pic pic-none" style={{ background: `linear-gradient(135deg, #0C1E3B, ${colour(card.section)})` }} aria-hidden="true" />;
  // eslint-disable-next-line @next/next/no-img-element -- cover pictures are served by the FA media host
  return <img className="pic" src={pic} alt="" width={w} height={h} loading={eager ? 'eager' : 'lazy'} decoding="async" fetchPriority={eager ? 'high' : undefined} />;
}

/** One big story with its picture, and the next two beside it. */
export function TopStories({ lang, cards }: { lang: Lang; cards: Card[] }) {
  const t = dict(lang);
  const [lead, ...side] = cards;
  if (!lead) return null;
  return (
    <section aria-labelledby="top" className="top">
      <h2 id="top" className="rail-title">{t.topStories}</h2>
      <div className="top-grid">
        <article className="lead" style={{ ['--sec' as any]: colour(lead.section) }}>
          <Link href={href(lang, `/news/${lead.slug}`)} className="lead-link" aria-label={lead.title}><Pic card={lead} w={1280} h={720} eager /></Link>
          <div className="lead-body">
            <Tags lang={lang} card={lead} />
            <h3><Link href={href(lang, `/news/${lead.slug}`)}>{lead.title}</Link></h3>
            {lead.summary && <p>{plain(lead.summary)}</p>}
          </div>
        </article>
        <div className="side-stories">
          {side.slice(0, 2).map(c => <Tile key={c.id} lang={lang} card={c} />)}
        </div>
      </div>
    </section>
  );
}

/** Picture card used in the grids. */
export function Tile({ lang, card }: { lang: Lang; card: Card }) {
  return (
    <article className="tile" style={{ ['--sec' as any]: colour(card.section) }}>
      <Link href={href(lang, `/news/${card.slug}`)} tabIndex={-1} aria-hidden="true"><Pic card={card} w={640} h={360} /></Link>
      <div className="tile-body">
        <Tags lang={lang} card={card} />
        <h3><Link href={href(lang, `/news/${card.slug}`)}>{card.title}</Link></h3>
        {card.summary && <p>{plain(card.summary)}</p>}
      </div>
    </article>
  );
}

/** Numbered one-line rows for the rest of the edition. */
export function Rows({ lang, cards, start }: { lang: Lang; cards: Card[]; start: number }) {
  const t = dict(lang);
  return (
    <ol className="rows" start={start}>
      {cards.map(c => (
        <li key={c.id} style={{ ['--sec' as any]: colour(c.section) }}>
          <Link href={href(lang, `/news/${c.slug}`)}>{c.title}</Link>
          <span className="meta">{t.sections[c.section] || c.section}{minutesOf(c) ? ` · ${minutesOf(c)} ${t.min}` : ''}</span>
        </li>
      ))}
    </ol>
  );
}

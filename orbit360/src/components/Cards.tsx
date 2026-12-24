import Link from 'next/link';
import { dict, href, type Lang } from '@/lib/i18n';
import type { Card } from '@/lib/api';

export function Tags({ lang, card }: { lang: Lang; card: Pick<Card, 'gsPaper' | 'section' | 'category' | 'importance' | 'readingTime'> }) {
  const t = dict(lang);
  const state = t.states[String(card.category).toUpperCase()];
  const minutes = String(card.readingTime || '').match(/\d+/)?.[0];
  return (
    <div className="tags">
      {card.gsPaper && <span className="gs">{card.gsPaper}</span>}
      <span className={state ? 'st' : ''}>{state || t.sections[card.section] || card.category}</span>
      {minutes && <span>{minutes} {t.min}</span>}
      {card.importance === 'HIGH' && <span className="hi-pri">{t.importance.HIGH}</span>}
    </div>
  );
}

export function StoryCard({ lang, card, image = false }: { lang: Lang; card: Card; image?: boolean }) {
  const pic = image && card.imageUrl && /^https?:\/\//.test(card.imageUrl) ? card.imageUrl : null;
  return (
    <article className={pic ? 'card with-pic' : 'card'}>
      {/* eslint-disable-next-line @next/next/no-img-element -- pictures come from the FA media hosts; the map is decorative next to the title */}
      {pic && <img className="card-pic" src={pic} alt="" loading="lazy" decoding="async" width={320} height={180} />}
      <Tags lang={lang} card={card} />
      <h3><Link href={href(lang, `/news/${card.slug}`)}>{card.title}</Link></h3>
      {card.summary && <p>{card.summary.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()}</p>}
    </article>
  );
}

const ORDER = ['NATIONAL', 'INTERNATIONAL', 'EDITORIAL', 'STATE', 'PLACES', 'ALSO'];

/** Stories grouped into the feed's blocks, in a fixed order. */
export function Grouped({ lang, cards }: { lang: Lang; cards: Card[] }) {
  const t = dict(lang);
  const groups = new Map<string, Card[]>();
  for (const c of cards) groups.set(c.section, [...(groups.get(c.section) || []), c]);
  const keys = [...groups.keys()].sort((a, b) => (ORDER.indexOf(a) + 99 * +(ORDER.indexOf(a) < 0)) - (ORDER.indexOf(b) + 99 * +(ORDER.indexOf(b) < 0)));
  return (
    <>
      {keys.map(k => (
        <section key={k} className="group" aria-labelledby={`g-${k}`}>
          <h2 id={`g-${k}`} className="group-title">{t.sections[k] || k}</h2>
          <div className="cards">{groups.get(k)!.map(c => <StoryCard key={c.id} lang={lang} card={c} />)}</div>
        </section>
      ))}
    </>
  );
}

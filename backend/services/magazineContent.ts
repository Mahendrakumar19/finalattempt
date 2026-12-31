/** Turns article HTML from the website into the pieces a compilation magazine prints. */
import * as cheerio from 'cheerio';
import sharp from 'sharp';

const DROP = 'script,style,iframe,object,embed,form,svg,video,audio,noscript,button,input,select,textarea,link,meta,base,.fa-source,hr';
const BLOCK = 'p,div,ul,ol,table,h1,h2,h3,h4,h5,h6,figure,aside,blockquote,section,article';
const load = (html: string) => cheerio.load(`<body>${html}</body>`);
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Print-ready HTML: no scripts, inline styles or cover picture; headings one size; the site's figures and boxes kept. */
export function printBody(html: string, pictures: boolean): string {
  const $ = load(html);
  $(DROP).remove();
  $('*').contents().filter((_, n) => n.type === 'comment').remove();
  $('p,em,i').filter((_, el) => /^\s*(source|sources|स्रोत)\s*:/i.test($(el).text()) && $(el).text().length < 200).remove();

  // Every picture becomes one simple figure. The decorative cover is left out.
  $('img').each((_, el) => {
    const src = String($(el).attr('src') || '');
    const holder = $(el).closest('figure,.image-wrap-container');
    const outer = holder.length ? holder.parents('figure').last().length ? holder.parents('figure').last() : holder : $(el);
    const caption = outer.find('figcaption').first().text().trim();
    const cover = /ca-cover-/i.test(src) || (!outer.is('figure') && outer.parent().is('body') && outer.prevAll().length === 0);
    if (!pictures || cover || !src || outer.is('.fa-fig')) { if (outer.is('.fa-fig')) $(el).remove(); else outer.remove(); return; }
    outer.replaceWith(`<figure class="fa-pic${outer.is('.fa-pib') ? ' fa-pib' : ''}"><img src="${esc(src)}" alt="${esc(String($(el).attr('alt') || ''))}">${caption ? `<figcaption>${esc(caption)}</figcaption>` : ''}</figure>`);
  });

  // Older articles have "Why in News?" as a bold line with a line break after it; print it as the heading it is
  $('b,strong').filter((_, el) => /^\s*(why in (the )?news|चर्चा में क्यों)\s*\??\s*:?\s*$/i.test($(el).text()) && !$(el).closest('h1,h2,h3,h4,h5,h6,li,aside').length)
    .each((_, el) => { const line = $(el).parent().is('p,font') && $(el).parent().text().trim() === $(el).text().trim() ? $(el).parent() : $(el); line.replaceWith(`<h3>${esc($(el).text().trim())}</h3>`); });
  // A line break just before or after a block only leaves an empty or stretched line
  $('br').filter((_, el) => {
    const beside = (step: 'prev' | 'next') => { let n: any = (el as any)[step]; while (n?.type === 'text' && !n.data.trim()) n = n[step]; return !n || (n.type === 'tag' && $(n).is(BLOCK)); };
    return beside('next') || beside('prev');
  }).remove();

  $('font,u,center').each((_, el) => { $(el).replaceWith($(el).contents()); });
  $('span').filter((_, el) => !$(el).parent().is('.fa-stats > li')).each((_, el) => { $(el).replaceWith($(el).contents()); });
  for (const el of $('div,section,article,blockquote').toArray().reverse()) {
    if ($(el).children(BLOCK).length) $(el).replaceWith($(el).contents()); else $(el).replaceWith($('<p></p>').append($(el).contents()));
  }
  $('h1,h2,h3,h4,h5,h6').each((_, el) => { $(el).replaceWith($('<h3></h3>').append($(el).contents())); });
  $('*').each((_, el: any) => {
    for (const name of Object.keys(el.attribs || {})) {
      const v = String(el.attribs[name]);
      if (name === 'class') { const keep = v.split(/\s+/).filter(c => /^fa-[a-z-]+$/.test(c)).join(' '); if (keep) el.attribs.class = keep; else delete el.attribs.class; }
      else if (name === 'href' ? !/^https?:\/\//i.test(v) : !['src', 'alt', 'colspan', 'rowspan'].includes(name)) delete el.attribs[name];
    }
  });
  for (const el of $('p,li,h3,ul,ol,b,strong,em,i,a').toArray().reverse()) if (!$(el).text().trim() && !$(el).find('img').length) $(el).remove();
  return ($('body').html() || '').trim();
}

/** The gist of an article: why it is in the news and its first few labelled facts. */
export function gist(body: string, summary: string, facts: number): string {
  const $ = load(body);
  $('figure,aside,.fa-key').remove();
  $('li ul, li ol').remove();
  // A paragraph inside a list item is one of the facts, and one ending in a colon only introduces a list
  const intro = $('p').filter((_, p) => { const x = $(p).text().trim(); return !$(p).closest('li,table').length && x.length > 40 && !/[:：]$/.test(x); }).first();
  const points = $('li').toArray();
  const labelled = points.filter(li => { const f = $(li).contents().filter((_, n) => n.type !== 'text' || !!$(n).text().trim()).first(); return f.is('b,strong') && /[:：]\s*$/.test(f.text().trim()); });
  const use = (labelled.length ? labelled : points).slice(0, facts);
  const lead = intro.length ? intro.html() : summary ? esc(summary) : '';
  return `${lead ? `<p>${lead}</p>` : ''}${use.length ? `<ul>${use.map(li => `<li>${$(li).html()}</li>`).join('')}</ul>` : ''}`;
}

const SOURCES: [RegExp, string, string][] = [
  [/(^|\.)pib\.gov\.in$/, 'PIB', 'PIB'], [/(^|\.)newsonair\.(gov\.in|com)$/, 'All India Radio', 'आकाशवाणी'], [/(^|\.)thehindu\.com$/, 'The Hindu', 'द हिंदू'],
  [/(^|\.)indianexpress\.com$/, 'The Indian Express', 'द इंडियन एक्सप्रेस'], [/(^|\.)ddnews\.gov\.in$/, 'DD News', 'डीडी न्यूज़'], [/(^|\.)pmindia\.gov\.in$/, 'Prime Minister’s Office', 'प्रधानमंत्री कार्यालय'],
  [/(^|\.)downtoearth\.org\.in$/, 'Down To Earth', 'डाउन टू अर्थ'], [/(^|\.)timesofindia\.indiatimes\.com$/, 'The Times of India', 'द टाइम्स ऑफ इंडिया'], [/(^|\.)hindustantimes\.com$/, 'Hindustan Times', 'हिंदुस्तान टाइम्स'],
  [/(^|\.)business-standard\.com$/, 'Business Standard', 'बिज़नेस स्टैंडर्ड'], [/(^|\.)economictimes\.indiatimes\.com$/, 'The Economic Times', 'द इकोनॉमिक टाइम्स'], [/(^|\.)livemint\.com$/, 'Mint', 'मिंट'],
];

/** The one source printed with an article: the best known of those it links to, or '' when it links to none of them. */
export function majorSource(html: string, lang: 'en' | 'hi'): string {
  const $ = load(html);
  const links = $('a[href]').toArray().map(el => ({ host: hostOf($(el).attr('href')).replace(/^www\./, ''), name: $(el).text() }));
  // A Google News link names the paper only in its text
  const found = SOURCES.find(([host, en]) => links.some(l => host.test(l.host) || (l.host === 'news.google.com' && l.name.toLowerCase().includes(en.toLowerCase()))));
  return found ? found[lang === 'hi' ? 2 : 1] : '';
}

/** The first picture of a body, as its figure. */
export const firstPicture = (body: string) => /<figure class="fa-pic">[\s\S]*?<\/figure>/.exec(body)?.[0] || '';

/** The separate items of a daily "Also in News" note. */
export function digestItems(body: string): { title: string; body: string }[] {
  const $ = load(body);
  return $('h3').toArray().filter(h => !$(h).closest('aside,figure').length).map(h => ({
    title: $(h).text().replace(/\s+/g, ' ').trim(),
    body: $(h).nextUntil('h3').toArray().filter(n => $(n).is('p,ul,ol')).map(n => $.html(n)).join(''),
  })).filter(x => x.title && x.body);
}

// ─────────────────────────── Pictures ────────────────────────────────────────

const hostOf = (url?: string) => { try { return new URL(String(url)).host; } catch { return ''; } };

/** Only pictures of our own sites are fetched, so an address inside an article cannot reach anything else. */
export function ownPicture(src: string): boolean {
  let u: URL;
  try { u = new URL(src); } catch { return false; }
  const own = ['finalattemptias.com', 'www.finalattemptias.com', 'orbit360.in', 'www.orbit360.in', hostOf(process.env.BACKEND_URL)].filter(Boolean);
  return /^https?:$/.test(u.protocol) && own.includes(u.host) && /^\/(api\/files|uploads)\//.test(u.pathname);
}

async function pictureData(src: string): Promise<string | null> {
  try {
    let input: Buffer;
    if (/^data:image\/(png|jpe?g|webp|gif);base64,/i.test(src)) input = Buffer.from(src.slice(src.indexOf(',') + 1), 'base64');
    else {
      const url = src.startsWith('/') && !src.startsWith('//') ? `${(process.env.BACKEND_URL || 'https://finalattemptias.com').replace(/\/+$/, '')}${src}` : src;
      if (!ownPicture(url)) return null;
      const res = await fetch(url, { signal: AbortSignal.timeout(20_000), redirect: 'error' });
      if (!res.ok || Number(res.headers.get('content-length') || 0) > 20_000_000) return null;
      input = Buffer.from(await res.arrayBuffer());
    }
    const out = await sharp(input).resize({ width: 900, withoutEnlargement: true }).flatten({ background: '#ffffff' }).jpeg({ quality: 78 }).toBuffer();
    return `data:image/jpeg;base64,${out.toString('base64')}`;
  } catch { return null; }
}

/** Puts small copies of the pictures inside the page itself. One that cannot be read is left out with its frame. */
export async function embedPictures(html: string): Promise<string> {
  const decode = (s: string) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const figures = /<figure class="(fa-pic(?: fa-pib)?)"><img src="([^"]*)"[^>]*>([\s\S]*?)<\/figure>/g;
  const sources = [...new Set([...html.matchAll(figures)].map(m => m[2]))];
  const data = new Map<string, string | null>();
  let next = 0;
  await Promise.all(Array.from({ length: 6 }, async () => { while (next < sources.length) { const s = sources[next++]; data.set(s, await pictureData(decode(s))); } }));
  return html.replace(figures, (_m, cls, src, rest) => (data.get(src) ? `<figure class="${cls}"><img src="${data.get(src)}" alt="">${rest}</figure>` : ''));
}

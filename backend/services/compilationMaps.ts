/**
 * The places of the "Map of the Month" (monthMap.ts) of a monthly magazine. The AI picks them from the month's own
 * articles; where they are comes from Wikipedia, never from the AI. An admin looks at both maps, corrects and saves.
 */
import sharp from 'sharp';
import { db, DynamicCurrentAffairArticle, mysqlPool } from '../db';
import { autoNewsAgent } from './autoNewsAgent';
import { monthMapPngs, PdfLang } from './compilationPdfRender';
import { saveNewVersion } from './compilationReview';
import { fitsMap, MapPlace, MapSide, PLACE_KINDS } from './monthMap';
import { STRAY_SCRIPT } from './newsStyle';
import { sectionOf } from './orbitShape';
import { coordinatesOf } from './placeMap';
import { ReviewError } from './reviewError';
import { ENGLISH_UNITS, HINDI, MIXED, numbersHold, plain } from './textChecks';

export const MAX_ON_MAP = 15;
const WANTED = 12;
/** A sentence with a park, river, port or the like in it. */
const GEOGRAPHY = /[^.]*\b(?:National Park|Tiger Reserve|Sanctuary|Wetland|Ramsar|Biosphere|River|Lake|Dam|Port|Island|Strait|Canal|Glacier|Pass|Hills|Fort|Temple|Airport|Space Cent(?:re|er)|Nuclear Power)\b[^.]*\./g;
export type MonthMaps = Partial<Record<MapSide, { places: MapPlace[]; image: Record<PdfLang, Buffer> }>>;

async function monthly(id: string) {
  const c = await db.getCompilationWithArticles(id);
  if (!c) throw new ReviewError('Compilation not found.', 404);
  if (c.type !== 'MONTHLY') throw new ReviewError('Only a monthly magazine has the Map of the Month.');
  return c;
}

export async function loadMapPlaces(id: string): Promise<MapPlace[]> {
  await db.getCompilationReleases(); // makes the tables on a server that does not have them yet
  const [rows]: any = await mysqlPool!.query('SELECT places FROM current_affair_compilation_maps WHERE compilation_id = ?', [id]);
  try { const v = JSON.parse(rows[0]?.places || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}

export async function countMapPlaces(): Promise<Map<string, number>> {
  const [rows]: any = await mysqlPool!.query('SELECT compilation_id, place_count FROM current_affair_compilation_maps');
  return new Map((rows || []).map((r: any) => [String(r.compilation_id), Number(r.place_count)] as const));
}

/** Both maps as pictures, or null when no places are saved. */
export async function monthMaps(places: MapPlace[], langs: PdfLang[]): Promise<MonthMaps | null> {
  if (!places.length) return null;
  const out: MonthMaps = {};
  for (const map of ['WORLD', 'INDIA'] as const) {
    const own = places.filter(p => p.map === map);
    if (!own.length) continue;
    const pngs = await monthMapPngs(map, own, langs);
    const image: any = {};
    for (const lang of langs) image[lang] = await sharp(pngs[lang]!).flatten({ background: '#ffffff' }).jpeg({ quality: 88 }).toBuffer();
    out[map] = { places: own, image };
  }
  return out;
}

/** The maps of a compilation in the language of the file being made. A magazine without them is still a magazine. */
export async function mapsFor(id: string, lang: PdfLang): Promise<MonthMaps | null> {
  try { return await monthMaps(await loadMapPlaces(id), [lang]); } catch (e: any) {
    console.error('[Month map] left out:', e?.message || e);
    return null;
  }
}

export async function openMonthMap(id: string) {
  const c = await monthly(id);
  return { version: c.updatedAt, places: await loadMapPlaces(id) };
}

const fetchJson = async (url: string, timeoutMs: number) => {
  const r = await fetch(url, { headers: { 'User-Agent': 'CurrentAffairsMaps/1.0' }, signal: AbortSignal.timeout(timeoutMs) });
  return r.ok ? r.json() : null;
};

/** Places of the month for both maps. Saves nothing. */
export async function suggestMapPlaces(id: string): Promise<MapPlace[]> {
  const c = await monthly(id);
  const rank = (a: DynamicCurrentAffairArticle) => (sectionOf(a) === 'PLACES' ? 4 : 0) + ({ HIGH: 2, MEDIUM: 1 }[String(a.importance).toUpperCase()] || 0);
  const articles = (c.articles as DynamicCurrentAffairArticle[]).filter(a => sectionOf(a) !== 'ALSO').sort((a, b) => rank(b) - rank(a)).slice(0, 260);
  if (!articles.length) throw new ReviewError('This compilation has no articles to take places from.');
  const texts = articles.map(a => plain(`${a.title}. ${a.content || ''}`));
  // Its beginning, and the sentences that name something found on a map
  const short = texts.map(t => `${t.slice(0, 260)} … ${(t.slice(260).match(GEOGRAPHY) || []).map(s => s.trim().slice(0, 160)).slice(0, 2).join(' … ')}`);
  const ask = async (map: MapSide) => {
    const reply: any = await autoNewsAgent.generateJson(`You choose the places for the "Map of the Month" of a current affairs magazine for UPSC and State PCS students. This is the map of ${map === 'WORLD' ? 'the WORLD. Every place must be OUTSIDE India; leave out all news on places in India' : 'INDIA. Every place must be INSIDE India or in its own waters; leave out all news on other countries'}.
Go through all the news below and choose the ${WANTED + 6} best places on this map: what an examiner would ask to find on it.
- "kind": "ROUTE" for a strait, canal, gulf, sea or shipping route; "PARK" for a national park, tiger reserve, wetland or other protected area; "RIVER" for a river; "CONFLICT" for a place of war, dispute or unrest; "PLACE" for anything else, such as an island, port, mountain, volcano, dam, space centre, monument, city, district or country. Use several kinds where the news has them.
- One specific place each, before whole ${map === 'WORLD' ? 'countries' : 'states'}. No capital that is only the seat of a government or of a meeting. No place twice.
- "name" in English, "name_hi" in Hindi. "wiki" is the exact title of the English Wikipedia article about this place, such as "Strait of Hormuz" or "Kaziranga National Park".
- "note": why it was in the news, in 8 to 16 words, only from the article, without words of praise. "note_hi" says the same in natural Hindi in Devanagari with the same numbers in the digits 0-9, units in Hindi.
- "article" is the number of the news.
Best places first. Return ONLY valid JSON: {"places":[{"kind":"ROUTE","name":"…","name_hi":"…","wiki":"…","note":"…","note_hi":"…","article":1}]}

${short.map((t, i) => `${i + 1}. ${t}`).join('\n')}`, 9000, 60000);
    return (Array.isArray(reply?.places) ? reply.places : []).map((p: any) => ({ ...p, map }));
  };
  const replies = await Promise.allSettled([ask('WORLD'), ask('INDIA')]);
  for (const r of replies) if (r.status === 'rejected') console.error('[Month map]', String(r.reason?.message || r.reason).slice(0, 300));
  if (replies.every(r => r.status === 'rejected')) throw new ReviewError('The AI did not answer. Its quota may be used up for now; try again later.', 503);
  const list = replies.flatMap(r => (r.status === 'fulfilled' ? r.value : [])).map((p: any) => ({
    map: p.map as MapSide, kind: PLACE_KINDS.find(k => k === String(p?.kind).toUpperCase()) || 'PLACE', name: plain(p?.name), name_hi: plain(p?.name_hi), wiki: plain(p?.wiki),
    note: plain(p?.note).replace(/\*/g, ''), note_hi: plain(p?.note_hi).replace(/\*/g, ''), source: texts[Number(p?.article) - 1] || '',
  })).filter((p: any) => p.name && p.wiki && HINDI.test(p.name_hi) && HINDI.test(p.note_hi) && !HINDI.test(p.name + p.note) && p.source
    && !STRAY_SCRIPT.test(p.name_hi + p.note_hi) && !MIXED.test(p.name_hi + p.note_hi) && !ENGLISH_UNITS.test(p.note_hi) && numbersHold(p.note, p.note_hi, p.source));
  const where = await coordinatesOf([...new Set<string>(list.map((p: any) => p.wiki))].slice(0, 50), fetchJson);
  const out: MapPlace[] = [], seen = new Set<string>();
  for (const { wiki, source: _source, ...p } of list) {
    const at = where.get(wiki);
    if (!at || seen.has(wiki) || !fitsMap(p.map, at.lat, at.lon) || out.filter(o => o.map === p.map).length >= WANTED) continue;
    seen.add(wiki);
    out.push({ ...p, lat: Math.round(at.lat * 1000) / 1000, lon: Math.round(at.lon * 1000) / 1000 });
  }
  if (!out.length) throw new ReviewError('No place could be found on the map. Try again later.', 502);
  return out;
}

function readPlaces(input: unknown): MapPlace[] {
  if (!Array.isArray(input)) throw new ReviewError('There is nothing to save.');
  const places = input.map((p: any, i): MapPlace => {
    const read = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim();
    const x: MapPlace = { map: p?.map, kind: p?.kind, name: read(p?.name), name_hi: read(p?.name_hi), note: read(p?.note), note_hi: read(p?.note_hi), lat: Number(p?.lat), lon: Number(p?.lon) };
    const which = x.name || `Place ${i + 1}`;
    if (!['WORLD', 'INDIA'].includes(x.map) || !PLACE_KINDS.includes(x.kind)) throw new ReviewError(`${which}: choose its map and its kind.`);
    if (!x.name || !HINDI.test(x.name_hi) || !x.note || !HINDI.test(x.note_hi)) throw new ReviewError(`${which} needs its name and note in both English and Hindi.`);
    if (x.name.length > 80 || x.name_hi.length > 80 || x.note.length > 220 || x.note_hi.length > 220) throw new ReviewError(`${which}: the name or the note is too long.`);
    if (STRAY_SCRIPT.test(x.name + x.name_hi + x.note + x.note_hi)) throw new ReviewError(`${which} has letters of another language in it. Correct it first.`);
    if (p?.lat === '' || p?.lon === '' || p?.lat == null || p?.lon == null || !Number.isFinite(x.lat) || !Number.isFinite(x.lon) || !fitsMap(x.map, x.lat, x.lon)) throw new ReviewError(`${which} is not on the ${x.map === 'INDIA' ? 'India' : 'world'} map. Check its latitude and longitude.`);
    return x;
  });
  for (const map of ['WORLD', 'INDIA']) if (places.filter(p => p.map === map).length > MAX_ON_MAP) throw new ReviewError(`Choose at most ${MAX_ON_MAP} places for each map.`);
  return places;
}

/** The two maps as an admin would print them, in English. */
export async function previewMonthMap(id: string, input: unknown): Promise<Partial<Record<MapSide, string>>> {
  await monthly(id);
  const maps = await monthMaps(readPlaces(input), ['en']);
  return Object.fromEntries(Object.entries(maps || {}).map(([k, v]) => [k, `data:image/jpeg;base64,${v!.image.en.toString('base64')}`]));
}

/** Saves the chosen places and makes the PDFs again. An empty list takes the maps out of the magazine. */
export async function saveMonthMap(id: string, version: string, input: unknown): Promise<void> {
  await monthly(id);
  const places = readPlaces(input);
  await saveNewVersion(id, version, conn => conn.query('INSERT INTO current_affair_compilation_maps (compilation_id, places, place_count, updated_at) VALUES (?, ?, ?, NOW(3)) ON DUPLICATE KEY UPDATE places = VALUES(places), place_count = VALUES(place_count), updated_at = NOW(3)', [id, JSON.stringify(places), places.length]));
}

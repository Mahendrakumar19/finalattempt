/**
 * "Map of the Month": one map of the world and one of India with the places that were in the news, numbered. Drawn from
 * the same public-domain data as the place maps (placeMap.ts), so India's borders are those of its official map. The
 * names of the places stand in a list beside the map.
 */
import { contains, Feature, findCountry, layer, linePathOf, norm, Position, pathOf, View } from './placeMap';

export type MapSide = 'WORLD' | 'INDIA';
export const PLACE_KINDS = ['PLACE', 'ROUTE', 'PARK', 'RIVER', 'CONFLICT'] as const;
export type PlaceKind = (typeof PLACE_KINDS)[number];
export interface MapPlace { map: MapSide; kind: PlaceKind; name: string; name_hi: string; note: string; note_hi: string; lat: number; lon: number }

export const KIND_COLOR: Record<PlaceKind, string> = { PLACE: '#1D4ED8', ROUTE: '#0F766E', PARK: '#15803D', RIVER: '#7E22CE', CONFLICT: '#B91C1C' };

/** The part of the earth each map shows: west, south, east, north. */
const BOX: Record<MapSide, [number, number, number, number]> = { WORLD: [-170, -57, 180, 80], INDIA: [66.5, 6, 98.8, 37.6] };
const WIDTH: Record<MapSide, number> = { WORLD: 1250, INDIA: 1080 };
/** How much taller a degree north is than a degree east, so that the shapes look right. */
const TALL: Record<MapSide, number> = { WORLD: 1.15, INDIA: 1 / Math.cos(22 * Math.PI / 180) };

/** Whether a point can be on this map: the India map also takes places in the sea around it, the world map nothing inside India. */
export function fitsMap(map: MapSide, lat: number, lon: number): boolean {
  const [w, s, e, n] = BOX[map], india = findCountry('India')!;
  if (!(lon > w && lon < e && lat > s && lat < n)) return false;
  const inside = contains(india, [lon, lat]);
  if (map === 'WORLD') return !inside;
  return inside || !layer('countries').some(f => f !== india && contains(f, [lon, lat]));
}

const RIVER_NAMES: Record<string, string> = { ganga: 'ganges', 'river ganga': 'ganges', kaveri: 'cauvery', cauvery: 'kaveri', indus: 'indus', sindhu: 'indus' };
const SEA = 'font-style="italic" font-weight="600" fill="#1F6FA8"';
const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const LAND = ['#F3E8CF', '#DFE9CC', '#F4DECD', '#E4DEEE', '#EADFCB', '#F2DDE2'];
const NORTH = ['Jammu and Kashmir', 'Ladakh'], NORTH_LAND = '#E4DEEE';
const ringsOf = (f: Feature): Position[][] => (f.geometry.type === 'Polygon' ? f.geometry.coordinates : f.geometry.coordinates.flat());
/** Usual Hindi names where the data has a rare one. */
const HINDI_NAMES: Record<string, string> = {
  'North Atlantic Ocean': 'उत्तरी अटलांटिक महासागर', 'South Atlantic Ocean': 'दक्षिणी अटलांटिक महासागर', 'North Pacific Ocean': 'उत्तरी प्रशांत महासागर', 'South Pacific Ocean': 'दक्षिणी प्रशांत महासागर',
  'INDIAN OCEAN': 'हिंद महासागर', 'Arctic Ocean': 'आर्कटिक महासागर', 'SOUTHERN OCEAN': 'दक्षिणी महासागर', China: 'चीन', 'Democratic Republic of the Congo': 'कांगो (डीआर)', Ladakh: 'लद्दाख', 'Tamil Nadu': 'तमिलनाडु', 'Andhra Pradesh': 'आंध्र प्रदेश', Goa: 'गोवा', Uttarakhand: 'उत्तराखंड', Jharkhand: 'झारखंड', Nagaland: 'नागालैंड',
};

export function monthMapSvg(map: MapSide, places: MapPlace[], lang: 'en' | 'hi'): { svg: string; width: number; height: number } {
  const [west, south, east, north] = BOX[map], width = WIDTH[map], scale = width / (east - west), tall = scale * TALL[map];
  const height = Math.round((north - south) * tall);
  const view: View = { bounds: [west, south, east, north], x: lon => (lon - west) * scale, y: lat => (north - lat) * tall };
  const india = findCountry('India')!, world = map === 'WORLD';
  const parts: string[] = [`<rect width="${width}" height="${height}" fill="#CFE6F3"/>`];

  layer('countries').forEach((f, i) => {
    const d = pathOf(f, view);
    if (d) parts.push(`<path d="${d}" fill="${f === india ? (world ? '#F9C77A' : NORTH_LAND) : world ? LAND[i % LAND.length] : '#EEF0F2'}" stroke="${world ? '#8B93A1' : '#9AA3AF'}" stroke-width="${world ? 0.8 : 1.2}"/>`);
  });
  if (!world) {
    // The data has no states for the areas held by Pakistan and China. All of Jammu and Kashmir and Ladakh gets one colour, and only the border between the two is drawn there
    const north = layer('india-states').filter(f => NORTH.includes(f.properties.name));
    layer('india-states').forEach((f, i) => { const d = pathOf(f, view); if (d && !north.includes(f)) parts.push(`<path d="${d}" fill="${LAND[i % LAND.length]}" stroke="#7C8594" stroke-width="1"/>`); });
    for (const f of north) parts.push(`<path d="${pathOf(f, view)}" fill="${NORTH_LAND}" stroke="${NORTH_LAND}" stroke-width="1.5"/>`);
    const [a, b] = north.map(f => ringsOf(f).flat()), other = new Set((b || []).map(p => p.join()));
    const border = (a || []).filter(p => other.has(p.join()));
    if (border.length) parts.push(`<path d="M${border.map(([lon, lat]) => `${view.x(lon).toFixed(1)} ${view.y(lat).toFixed(1)}`).join('L')}" fill="none" stroke="#7C8594" stroke-width="1"/>`);
  }
  for (const f of layer('lakes')) { const d = pathOf(f, view); if (d) parts.push(`<path d="${d}" fill="#CFE6F3"/>`); }
  const river = (f: Feature) => norm(String(f.properties.name || ''));
  for (const f of layer('rivers')) if (Number(f.properties.rank ?? 9) <= (world ? 1 : 6)) { const d = linePathOf(f, view); if (d) parts.push(`<path d="${d}" fill="none" stroke="#6FB1DC" stroke-width="${world ? 1 : 1.8}"/>`); }
  if (!world) parts.push(`<path d="${pathOf(india, view)}" fill="none" stroke="#334155" stroke-width="2.6"/>`);

  // A river in the news is drawn along its whole course, as far as the data has it
  for (const p of places.filter(x => x.kind === 'RIVER')) {
    const key = norm(p.name).replace(/\b(river|basin)\b/g, '').trim();
    for (const f of layer('rivers')) if (river(f) && [key, RIVER_NAMES[key]].includes(river(f))) { const d = linePathOf(f, view); if (d) parts.push(`<path d="${d}" fill="none" stroke="${KIND_COLOR.RIVER}" stroke-width="${world ? 3 : 4.5}" stroke-linecap="round"/>`); }
  }

  // Numbers that would cover each other move apart, with a line back to their place
  const r = world ? 16 : 18;
  const marks = places.map(p => ({ p, x: view.x(p.lon), y: view.y(p.lat), px: view.x(p.lon), py: view.y(p.lat) }));
  for (let round = 0; round < 200; round++) {
    let moved = false;
    for (let i = 0; i < marks.length; i++) for (let j = i + 1; j < marks.length; j++) {
      const a = marks[i], b = marks[j], dx = b.x - a.x || (j - i) * 0.1, dy = b.y - a.y || 0.1, far = Math.hypot(dx, dy), need = r * 2 + 4;
      if (far >= need) continue;
      const push = (need - far) / 2 + 0.5;
      a.x -= dx / far * push; a.y -= dy / far * push; b.x += dx / far * push; b.y += dy / far * push;
      moved = true;
    }
    for (const m of marks) { m.x = Math.min(width - r - 6, Math.max(r + 6, m.x)); m.y = Math.min(height - r - 6, Math.max(r + 6, m.y)); }
    if (!moved) break;
  }

  // Names of seas, big countries and states, where nothing is in the way
  const taken = marks.flatMap(m => [[m.x - r, m.y - r, m.x + r, m.y + r], [m.px - 5, m.py - 5, m.px + 5, m.py + 5]]);
  const names: string[] = [];
  const name = (f: Feature, at: Position, size: number, style: string, upper = false) => {
    const own = String(lang === 'hi' ? HINDI_NAMES[f.properties.name] || HINDI_NAMES[f.properties.short] || f.properties.hi || '' : f.properties.short || f.properties.name || '').replace(/^SOUTHERN OCEAN$/, 'Southern Ocean').replace(/^INDIAN OCEAN$/, 'Indian Ocean').replace(/^Democratic Republic of the Congo$/, 'DR Congo');
    const words = upper && lang === 'en' ? own.toUpperCase() : own;
    if (!words) return;
    // A name moves only within its own country or state, so that it never stands on the neighbour; a sea moves a little
    const land = f.geometry.type !== 'Point', step = size * 0.8;
    const moves = [...Array(17 * 17)].map((_, i) => [(i % 17 - 8) * step, (Math.floor(i / 17) - 8) * step]).sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1])).slice(0, land ? 289 : 25);
    for (const s of land ? [size, size * 0.86, size * 0.72] : [size]) {
      const half = [...words].length * s * (lang === 'hi' ? 0.28 : upper ? 0.36 : 0.3);
      for (const [dx, dy] of moves) {
        const x = view.x(at[0]) + dx, y = view.y(at[1]) + dy, box = [x - half, y - s, x + half, y + s * 0.4];
        if (box[0] < 6 || box[2] > width - 6 || box[1] < 6 || box[3] > height - 6 || taken.some(t => box[2] > t[0] && box[0] < t[2] && box[3] > t[1] && box[1] < t[3])) continue;
        if (land && (dx || dy) && !contains(f, [west + x / scale, north - (y - s * 0.35) / tall])) continue;
        taken.push(box);
        names.push(`<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${s.toFixed(1)}" text-anchor="middle" ${style}>${xml(words)}</text>`);
        return;
      }
    }
  };
  const inside = ([lon, lat]: Position) => lon > west && lon < east && lat > south && lat < north;
  const country = (f: Feature) => name(f, [Number(f.properties.lx), Number(f.properties.ly)], world ? 17 : 22, `font-weight="600" fill="#475569"`, true);
  if (world) for (const f of layer('countries')) if (f === india || Number(f.properties.minLabel) <= 2) country(f);
  if (!world) {
    const small = /Chandigarh|Dadra|Puducherry|Lakshadweep|Andaman/;
    for (const f of layer('india-states')) if (!small.test(f.properties.name)) name(f, [Number(f.properties.lon), Number(f.properties.lat)], /Goa|Tripura|Sikkim|Delhi|Nagaland|Manipur|Mizoram|Meghalaya/.test(f.properties.name) ? 14 : 18, `font-weight="600" fill="#334155" stroke="#FFFFFF" stroke-width="3" paint-order="stroke"`);
    for (const f of layer('countries')) if (f !== india && inside([Number(f.properties.lx), Number(f.properties.ly)])) country(f);
  }
  if (!world) for (const f of layer('seas')) if (f.properties.name === 'Arabian Sea') name(f, [70, 15.5], 24, SEA);
  for (const f of layer('seas')) if (f.geometry && inside(f.geometry.coordinates) && Number(f.properties.rank ?? 9) <= (world ? 1 : 2)) name(f, f.geometry.coordinates, Number(f.properties.rank) === 0 ? 22 : world ? 15 : 24, SEA);

  const pins = marks.map((m, i) => {
    const color = KIND_COLOR[m.p.kind], away = Math.hypot(m.x - m.px, m.y - m.py) > r * 0.6;
    return `${away ? `<path d="M${m.px.toFixed(1)} ${m.py.toFixed(1)}L${m.x.toFixed(1)} ${m.y.toFixed(1)}" stroke="${color}" stroke-width="2.5"/><circle cx="${m.px.toFixed(1)}" cy="${m.py.toFixed(1)}" r="5" fill="${color}" stroke="#FFFFFF" stroke-width="1.5"/>` : ''}`
      + `<!--n--><circle cx="${m.x.toFixed(1)}" cy="${m.y.toFixed(1)}" r="${r}" fill="${color}" stroke="#FFFFFF" stroke-width="3"/><text x="${m.x.toFixed(1)}" y="${(m.y + r * 0.38).toFixed(1)}" font-size="${r * 1.12}" font-weight="700" text-anchor="middle" fill="#FFFFFF">${i + 1}</text>`;
  });
  // All lines first, so that none runs across a number
  const [lines, dots] = [pins.map(p => p.split('<!--n-->')[0]), pins.map(p => p.split('<!--n-->')[1])];
  return { width, height, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Poppins, 'Noto Sans Devanagari', sans-serif">${parts.join('')}${names.join('')}${lines.join('')}${dots.join('')}<rect x="1" y="1" width="${width - 2}" height="${height - 2}" fill="none" stroke="#475569" stroke-width="2"/></svg>` };
}

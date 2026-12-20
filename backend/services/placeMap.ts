/**
 * Our own political map for "Places in News" and other place-based articles.
 *
 * Drawn from Natural Earth data (public domain, no credit needed), kept in data/maps. The countries layer
 * is Natural Earth's India point-of-view edition, so India's borders (all of Jammu & Kashmir, Ladakh and
 * Arunachal Pradesh) match the official map of India.
 *
 * The place is put in the middle and highlighted; its neighbours, capitals, big cities, seas, rivers and
 * lakes around it are drawn and named, like an atlas page.
 */
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

type Position = number[];
interface Feature {
  properties: Record<string, any>;
  geometry: { type: string; coordinates: any } | null;
  /** [minLon, minLat, maxLon, maxLat], filled in on load */
  bbox?: number[];
}

export interface MapTarget {
  /** English name, e.g. "Nepal", "Strait of Hormuz", "Wayanad district" */
  name: string;
  /** country | state | district | region | sea | strait | river | lake | mountain | island | protected area | city */
  kind?: string;
  /** Country the place is in or next to, e.g. "Iran" for the Strait of Hormuz */
  country?: string;
  /** Coordinates of the place (from Wikipedia), needed for anything that is not a country or an Indian state */
  lat?: number;
  lon?: number;
}

const W = 1200;
const H = 900;
const FONT = "'Segoe UI','DejaVu Sans',Arial,sans-serif";
const COLORS = {
  water: '#bfe1f4',
  land: '#f4efe4',
  focus: '#f7c873',
  focusEdge: '#b45309',
  border: '#8b8f97',
  stateLine: '#b9b0a0',
  river: '#6fb3e0',
  label: '#4b4740',
  focusLabel: '#7c2d12',
  sea: '#1f6fa8',
};

// ─── data ────────────────────────────────────────────────────────────────────

const DATA_DIRS = [
  path.join(__dirname, '..', 'data', 'maps'),
  path.join(__dirname, '..', '..', 'data', 'maps'),
  path.join(__dirname, '..', '..', '..', 'data', 'maps'),
  path.join(process.cwd(), 'data', 'maps'),
  path.join(process.cwd(), 'backend', 'data', 'maps'),
];
const layers = new Map<string, Feature[]>();

function layer(name: string): Feature[] {
  const cached = layers.get(name);
  if (cached) return cached;
  const dir = DATA_DIRS.find(d => fs.existsSync(path.join(d, `${name}.json`)));
  if (!dir) throw new Error(`map data "${name}" not found`);
  const features: Feature[] = JSON.parse(fs.readFileSync(path.join(dir, `${name}.json`), 'utf8')).features || [];
  for (const f of features) f.bbox = f.geometry ? bboxOf(f.geometry) : [0, 0, 0, 0];
  layers.set(name, features);
  return features;
}

function eachPosition(coords: any, fn: (p: Position) => void) {
  if (typeof coords[0] === 'number') fn(coords);
  else for (const c of coords) eachPosition(c, fn);
}

function bboxOf(geometry: { coordinates: any }): number[] {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  eachPosition(geometry.coordinates, ([x, y]) => {
    if (x < b[0]) b[0] = x;
    if (y < b[1]) b[1] = y;
    if (x > b[2]) b[2] = x;
    if (y > b[3]) b[3] = y;
  });
  return b;
}

function polygonsOf(f: Feature): Position[][][] {
  if (!f.geometry) return [];
  if (f.geometry.type === 'Polygon') return [f.geometry.coordinates];
  if (f.geometry.type === 'MultiPolygon') return f.geometry.coordinates;
  return [];
}

function ringArea(ring: Position[]): number {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += (ring[j][0] + ring[i][0]) * (ring[j][1] - ring[i][1]);
  return Math.abs(a / 2);
}

/** Bounding box of a country's main land: its biggest polygon and any polygon at least a fifth of its size. */
function mainBbox(f: Feature): number[] {
  const polys = polygonsOf(f).map(p => ({ p, area: ringArea(p[0]) }));
  const biggest = Math.max(...polys.map(x => x.area));
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { p, area } of polys) {
    if (area < biggest / 5) continue;
    const pb = bboxOf({ coordinates: p });
    b[0] = Math.min(b[0], pb[0]); b[1] = Math.min(b[1], pb[1]);
    b[2] = Math.max(b[2], pb[2]); b[3] = Math.max(b[3], pb[3]);
  }
  return b;
}

function pointInRing([x, y]: Position, ring: Position[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function contains(f: Feature, p: Position): boolean {
  const b = f.bbox!;
  if (p[0] < b[0] || p[0] > b[2] || p[1] < b[1] || p[1] > b[3]) return false;
  return polygonsOf(f).some(poly => pointInRing(p, poly[0]) && !poly.slice(1).some(hole => pointInRing(p, hole)));
}

// ─── matching names ──────────────────────────────────────────────────────────

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const ALIASES: Record<string, string> = {
  'united states of america': 'united states', usa: 'united states', us: 'united states', uk: 'united kingdom',
  'great britain': 'united kingdom', britain: 'united kingdom', 'peoples republic of china': 'china',
  'republic of korea': 'south korea', 'korea south': 'south korea', 'dprk': 'north korea', 'turkiye': 'turkey',
  'russian federation': 'russia', 'czech republic': 'czechia', 'ivory coast': 'cote d ivoire', burma: 'myanmar',
  'state of palestine': 'palestine', 'uae': 'united arab emirates', 'drc': 'democratic republic of the congo',
};

function findCountry(name?: string): Feature | null {
  if (!name) return null;
  let key = norm(name).replace(/^the /, '');
  key = ALIASES[key] || key;
  return layer('countries').find(f => [f.properties.name, f.properties.short].some(n => n && norm(String(n)) === key)) || null;
}

function findIndianState(name?: string): Feature | null {
  if (!name) return null;
  const key = norm(name).replace(/\b(state|union territory|ut)\b/g, '').trim();
  return layer('india-states').find(f => norm(String(f.properties.name || '')) === key) || null;
}

// ─── projection ──────────────────────────────────────────────────────────────

const mercY = (lat: number) => (Math.log(Math.tan(Math.PI / 4 + (Math.max(-85, Math.min(85, lat)) * Math.PI) / 360)) * 180) / Math.PI;

interface View {
  bounds: number[]; // lon/lat box shown
  x: (lon: number) => number;
  y: (lat: number) => number;
}

/** A view that shows `b` (lon/lat box) with some sea or land around it, at the image's aspect ratio. */
function makeView(b: number[], pad = 0.3, minSpan = 2): View {
  const cx = (b[0] + b[2]) / 2;
  const cy = (b[1] + b[3]) / 2;
  const halfW = (Math.max(b[2] - b[0], minSpan) / 2) * (1 + pad * 2);
  const halfH = (Math.max(b[3] - b[1], minSpan) / 2) * (1 + pad * 2);
  const x0 = cx - halfW, x1 = cx + halfW;
  const y0 = Math.max(-80, cy - halfH), y1 = Math.min(82, cy + halfH);
  // projected box, widened to the image's aspect ratio
  let px0 = x0, px1 = x1, py0 = mercY(y0), py1 = mercY(y1);
  const aspect = W / H;
  if ((px1 - px0) / (py1 - py0) < aspect) {
    const w = (py1 - py0) * aspect, mid = (px0 + px1) / 2;
    px0 = mid - w / 2; px1 = mid + w / 2;
  } else {
    const h = (px1 - px0) / aspect, mid = (py0 + py1) / 2;
    py0 = mid - h / 2; py1 = mid + h / 2;
  }
  const scale = W / (px1 - px0);
  const lat = (m: number) => (Math.atan(Math.exp((m * Math.PI) / 180)) * 360) / Math.PI - 90;
  return {
    bounds: [px0, lat(py0), px1, lat(py1)],
    x: lon => (lon - px0) * scale,
    y: la => (py1 - mercY(la)) * scale,
  };
}

const overlaps = (b: number[], v: number[]) => !(b[2] < v[0] || b[0] > v[2] || b[3] < v[1] || b[1] > v[3]);

function pathOf(f: Feature, v: View): string {
  const ring = (r: Position[]) => {
    let d = '';
    let lastX = NaN, lastY = NaN;
    r.forEach(([lon, la], i) => {
      const x = Math.round(v.x(lon) * 10) / 10, y = Math.round(v.y(la) * 10) / 10;
      if (i && x === lastX && y === lastY) return;
      d += `${i ? 'L' : 'M'}${x} ${y}`;
      lastX = x; lastY = y;
    });
    return d + 'Z';
  };
  return polygonsOf(f).filter(p => overlaps(bboxOf({ coordinates: p }), v.bounds)).map(p => p.map(ring).join('')).join('');
}

function linePathOf(f: Feature, v: View): string {
  if (!f.geometry) return '';
  const lines: Position[][] = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : [];
  return lines.map(l => l.map(([lon, la], i) => `${i ? 'L' : 'M'}${Math.round(v.x(lon))} ${Math.round(v.y(la))}`).join('')).join('');
}

// ─── labels ──────────────────────────────────────────────────────────────────

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

class Labels {
  private boxes: number[][] = [];
  readonly out: string[] = [];

  /** Places a label unless it would cover one already placed or run off the image. */
  add(text: string, x: number, y: number, size: number, opts: { weight?: number; fill?: string; italic?: boolean; spacing?: number; anchor?: 'middle' | 'start'; halo?: boolean } = {}): boolean {
    const spacing = opts.spacing || 0;
    const w = text.length * size * 0.6 + text.length * spacing;
    const x0 = opts.anchor === 'start' ? x : x - w / 2;
    const box = [x0 - 4, y - size, x0 + w + 4, y + size * 0.3];
    if (box[0] < 6 || box[2] > W - 6 || box[1] < 6 || box[3] > H - 6) return false;
    if (this.boxes.some(b => !(box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3]))) return false;
    this.boxes.push(box);
    this.out.push(`<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${size}" font-weight="${opts.weight || 600}"${opts.italic ? ' font-style="italic"' : ''}${spacing ? ` letter-spacing="${spacing}"` : ''} text-anchor="${opts.anchor || 'middle'}" fill="${opts.fill || COLORS.label}"${opts.halo === false ? '' : ' stroke="#ffffff" stroke-width="3.5" stroke-linejoin="round" paint-order="stroke"'}>${xml(text)}</text>`);
    return true;
  }

  /** Reserves the space of a marker so labels do not cover it. */
  reserve(x: number, y: number, r: number) {
    this.boxes.push([x - r, y - r, x + r, y + r]);
  }
}

/**
 * Where a country's name can go: its own label point when that is on the map, otherwise points of a grid
 * over the part of the country that is on the map, nearest that part's middle first.
 */
function labelSpots(f: Feature, view: View): Position[] {
  const v = view.bounds;
  const own: Position = [Number(f.properties.lx), Number(f.properties.ly)];
  const spots: Position[] = [];
  const insetX = (v[2] - v[0]) * 0.06, insetY = (v[3] - v[1]) * 0.06;
  if (own[0] > v[0] + insetX && own[0] < v[2] - insetX && own[1] > v[1] + insetY && own[1] < v[3] - insetY) spots.push(own);
  const b = f.bbox!;
  const x0 = Math.max(b[0], v[0] + insetX), x1 = Math.min(b[2], v[2] - insetX);
  const y0 = Math.max(b[1], v[1] + insetY), y1 = Math.min(b[3], v[3] - insetY);
  if (x1 <= x0 || y1 <= y0) return spots;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const grid: Position[] = [];
  for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6; j++) grid.push([x0 + ((x1 - x0) * i) / 6, y0 + ((y1 - y0) * j) / 6]);
  return [...spots, ...grid
    .filter(p => contains(f, p))
    .sort((a, b2) => Math.hypot(a[0] - cx, a[1] - cy) - Math.hypot(b2[0] - cx, b2[1] - cy))];
}

// ─── the map ─────────────────────────────────────────────────────────────────

const SPAN_BY_KIND: Array<[RegExp, number]> = [
  [/district|city|town|protected|park|reserve|wetland|sanctuary|ramsar/i, 3],
  [/island|lake|pass|strait|channel/i, 5],
  [/mountain|range|glacier|plateau/i, 7],
  [/gulf|bay/i, 9],
  [/river/i, 12],
  [/sea|region|desert/i, 14],
  [/ocean/i, 50],
];

/**
 * PNG of a political map centred on the place, or null when the place cannot be located
 * (not a country or Indian state, and no coordinates given).
 */
export async function renderPlaceMap(target: MapTarget): Promise<Buffer | null> {
  const countries = layer('countries');
  const states = layer('india-states');
  const kind = String(target.kind || '');
  const name = String(target.name || '').trim();
  if (!name) return null;

  // What is highlighted, and the box the map must show
  let focusCountry: Feature | null = null;
  let focusState: Feature | null = null;
  let point: Position | null = null;
  let box: number[] | null = null;

  const asCountry = /state|district|sea|strait|river|lake|mountain|island|park|reserve|city/i.test(kind) ? null : findCountry(name);
  const asState = asCountry ? null : findIndianState(name.replace(/\s+district$/i, ''));
  if (asCountry) {
    focusCountry = asCountry;
    box = mainBbox(asCountry);
  } else if (asState && !/district|city/i.test(kind)) {
    focusState = asState;
    box = mainBbox(asState);
  } else if (Number.isFinite(target.lat) && Number.isFinite(target.lon)) {
    point = [Number(target.lon), Number(target.lat)];
    // a named sea or gulf has its size in the data; anything else gets a span for its kind
    const sea = layer('seas').find(f => norm(String(f.properties.name || '')) === norm(name));
    let span = (SPAN_BY_KIND.find(([re]) => re.test(kind)) || [null, 6])[1] as number;
    if (sea && /sea|gulf|bay|strait|channel/i.test(String(sea.properties.cls || ''))) span = Math.max(4, Math.min(40, Math.max(Number(sea.properties.bw) || 0, Number(sea.properties.bh) || 0) * 0.9));
    box = [point[0] - span / 2, point[1] - span / 2, point[0] + span / 2, point[1] + span / 2];
    focusState = /district|city|town|park|reserve|wetland|sanctuary/i.test(kind) ? states.find(f => contains(f, point!)) || null : null;
    if (!focusState && /district|city|town|park|reserve|wetland|sanctuary|island|mountain|lake/i.test(kind)) {
      focusCountry = countries.find(f => contains(f, point!)) || null;
    }
  } else {
    return null;
  }
  if (!box || !box.every(Number.isFinite)) return null;

  const isCountry = !!asCountry;
  const view = makeView(box, isCountry ? 0.35 : focusState ? 0.45 : 0, 2);
  const span = view.bounds[2] - view.bounds[0];
  const parts: string[] = [`<rect width="${W}" height="${H}" fill="${COLORS.water}"/>`];

  // land
  const visible = countries.filter(f => overlaps(f.bbox!, view.bounds));
  for (const f of visible) {
    const d = pathOf(f, view);
    if (d) parts.push(`<path d="${d}" fill="${f === focusCountry ? COLORS.focus : COLORS.land}" stroke="${COLORS.border}" stroke-width="1.3" stroke-linejoin="round"/>`);
  }

  // Indian states, when the map is close enough to read them
  const showStates = span < 45 && overlaps(countries.find(f => f.properties.a3 === 'IND')?.bbox || [0, 0, 0, 0], view.bounds);
  if (showStates) {
    for (const f of states.filter(s => overlaps(s.bbox!, view.bounds))) {
      const d = pathOf(f, view);
      if (!d) continue;
      parts.push(f === focusState
        ? `<path d="${d}" fill="${COLORS.focus}" stroke="${COLORS.focusEdge}" stroke-width="2"/>`
        : `<path d="${d}" fill="none" stroke="${COLORS.stateLine}" stroke-width="0.9" stroke-dasharray="4 3"/>`);
    }
  }

  // lakes and rivers
  for (const f of layer('lakes').filter(l => overlaps(l.bbox!, view.bounds))) {
    const d = pathOf(f, view);
    if (d) parts.push(`<path d="${d}" fill="${COLORS.water}" stroke="${COLORS.river}" stroke-width="0.8"/>`);
  }
  const riverRank = span > 30 ? 3 : span > 12 ? 5 : 9;
  for (const f of layer('rivers').filter(r => overlaps(r.bbox!, view.bounds) && Number(r.properties.rank ?? 9) <= riverRank)) {
    const d = linePathOf(f, view);
    if (d) parts.push(`<path d="${d}" fill="none" stroke="${COLORS.river}" stroke-width="1.6" stroke-linecap="round"/>`);
  }

  // focus outline on top of the neighbours' borders
  if (focusCountry) {
    const d = pathOf(focusCountry, view);
    if (d) parts.push(`<path d="${d}" fill="none" stroke="${COLORS.focusEdge}" stroke-width="2.4" stroke-linejoin="round"/>`);
  }

  const labels = new Labels();
  const inView = ([lon, la]: Position) => lon > view.bounds[0] && lon < view.bounds[2] && la > view.bounds[1] && la < view.bounds[3];

  // the place itself first, so nothing covers its name (a sea or gulf is named in the water, without a pin)
  const isWaterBody = /\b(sea|gulf|bay|ocean)\b/i.test(kind) || /\b(sea|gulf|bay|ocean)\b/i.test(name);
  if (point && isWaterBody) {
    const sea = layer('seas').find(f => norm(String(f.properties.name || '')) === norm(name));
    const at: Position = sea?.geometry && inView(sea.geometry.coordinates) ? sea.geometry.coordinates : point;
    labels.add(name.toUpperCase(), view.x(at[0]), view.y(at[1]), 34, { weight: 800, italic: true, fill: COLORS.sea, spacing: 6, halo: false });
  } else if (point) {
    const x = view.x(point[0]), y = view.y(point[1]);
    parts.push(`<circle cx="${x}" cy="${y}" r="13" fill="#dc2626" fill-opacity="0.22"/><circle cx="${x}" cy="${y}" r="7" fill="#dc2626" stroke="#ffffff" stroke-width="2.5"/>`);
    labels.reserve(x, y, 14);
    const placed = labels.add(name, x, y - 22, 26, { weight: 800, fill: '#991b1b' }) || labels.add(name, x, y + 42, 26, { weight: 800, fill: '#991b1b' });
    if (!placed) labels.add(name, x + 16, y + 8, 22, { weight: 800, fill: '#991b1b', anchor: 'start' });
  }

  // capitals, then big cities when the map is close in
  const places = layer('places').filter(p => p.geometry && inView(p.geometry.coordinates));
  const capitals = places.filter(p => Number(p.properties.cap) === 1);
  const cities = span < 18 ? places.filter(p => Number(p.properties.cap) !== 1).sort((a, b) => Number(b.properties.pop) - Number(a.properties.pop)).slice(0, span < 8 ? 10 : 6) : [];
  const cityMarks: string[] = [];
  for (const p of [...capitals, ...cities]) {
    const [lon, la] = p.geometry!.coordinates;
    const x = view.x(lon), y = view.y(la);
    const cap = Number(p.properties.cap) === 1;
    if (!labels.add(String(p.properties.name), x + 9, y + 6, cap ? 19 : 16, { weight: cap ? 700 : 500, fill: '#292524', anchor: 'start' })) continue;
    cityMarks.push(cap
      ? `<rect x="${x - 5}" y="${y - 5}" width="10" height="10" fill="#b91c1c" stroke="#ffffff" stroke-width="1.5"/>`
      : `<circle cx="${x}" cy="${y}" r="4.5" fill="#ffffff" stroke="#292524" stroke-width="2"/>`);
  }

  // country names, biggest on screen first
  const countryLabels = visible
    .map(f => {
      const b = mainBbox(f);
      const w = Math.min(view.x(b[2]), W) - Math.max(view.x(b[0]), 0);
      return { f, w };
    })
    .filter(c => c.w > 50)
    .sort((a, b) => (a.f === focusCountry ? -1 : b.f === focusCountry ? 1 : b.w - a.w));
  for (const { f, w } of countryLabels) {
    const focus = f === focusCountry;
    const text = String(f.properties.short || f.properties.name).toUpperCase();
    const size = Math.round(Math.max(15, Math.min(focus ? 38 : 30, w / Math.max(6, text.length) / 1.1)));
    const style = { weight: focus ? 800 : 700, fill: focus ? COLORS.focusLabel : COLORS.label, spacing: size > 20 ? 3 : 1.5 };
    // the country's name never sits on the highlighted state (e.g. "INDIA" across Arunachal Pradesh)
    for (const [lon, la] of labelSpots(f, view).filter(p => !focusState || !contains(focusState, p))) {
      if (labels.add(text, view.x(lon), view.y(la), size, style)) break;
    }
  }

  // Indian state names when the map is close in
  if (showStates && span < 25) {
    for (const f of states.filter(s => overlaps(s.bbox!, view.bounds))) {
      const p: Position = [Number(f.properties.lon), Number(f.properties.lat)];
      if (!inView(p) || !contains(f, p)) continue;
      const focus = f === focusState;
      labels.add(focus ? String(f.properties.name).toUpperCase() : String(f.properties.name), view.x(p[0]), view.y(p[1]), focus ? 28 : 15, { weight: focus ? 800 : 600, fill: focus ? COLORS.focusLabel : '#78716c', spacing: focus ? 2 : 0 });
    }
  }

  // seas
  const seaRank = span > 40 ? 1 : span > 15 ? 3 : 6;
  for (const f of layer('seas').filter(s => s.geometry && inView(s.geometry.coordinates) && Number(s.properties.rank ?? 9) <= seaRank)) {
    const [lon, la] = f.geometry!.coordinates;
    const own = point && norm(String(f.properties.name)) === norm(name);
    if (own && isWaterBody) continue;
    labels.add(String(f.properties.name), view.x(lon), view.y(la), own ? 26 : 18, { weight: own ? 800 : 600, italic: true, fill: COLORS.sea, halo: false });
  }

  // north arrow and frame
  const compass = `<g transform="translate(${W - 52},62)"><path d="M0 -30 L11 8 L0 1 L-11 8 Z" fill="#334155"/><text y="30" font-size="18" font-weight="800" text-anchor="middle" fill="#334155">N</text></g>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${FONT}">
${parts.join('\n')}
${cityMarks.join('')}
${labels.out.join('\n')}
${compass}
<rect x="1.5" y="1.5" width="${W - 3}" height="${H - 3}" fill="none" stroke="#64748b" stroke-width="3"/>
</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

/** Latitude and longitude of a place from its English Wikipedia article. */
export async function wikipediaCoordinates(title: string, fetchJson: (url: string, timeoutMs: number) => Promise<any>): Promise<{ lat: number; lon: number } | null> {
  try {
    const api = `https://en.wikipedia.org/w/api.php?action=query&prop=coordinates&redirects=1&format=json&titles=${encodeURIComponent(title)}`;
    const data = await fetchJson(api, 12000);
    const page: any = Object.values(data?.query?.pages || {})[0];
    const c = page?.coordinates?.[0];
    return c && Number.isFinite(c.lat) && Number.isFinite(c.lon) ? { lat: Number(c.lat), lon: Number(c.lon) } : null;
  } catch {
    return null;
  }
}

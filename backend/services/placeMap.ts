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
  /** Outline of the place (province, district, park, lake…) as a GeoJSON Polygon or MultiPolygon, when known */
  shape?: { type: string; coordinates: any } | null;
}

const W = 1200;
const H = 900;
const FONT = "'Segoe UI','DejaVu Sans',Arial,sans-serif";
const COLORS = {
  water: '#cfe6f3',
  grid: '#a8cbe0',
  land: '#f4efe4',
  focus: '#f59e0b',
  focusSoft: '#fcd9a0',
  focusEdge: '#9a3412',
  border: '#6b6f78',
  stateLine: '#a8a29e',
  river: '#5aa7da',
  label: '#3f3a33',
  focusLabel: '#7c2d12',
  sea: '#1f6fa8',
};
// Atlas-style country colours (muted, like a wall map); neighbours get different ones
const PALETTE = ['#f3e2a9', '#d6e5bd', '#f5d0b9', '#dcd2ea', '#ead9c0', '#f2d4dc', '#e3e8b8'];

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

  /** Reserves a rectangle (legend, scale bar, compass). */
  reserveBox(x0: number, y0: number, x1: number, y1: number) {
    this.boxes.push([x0, y0, x1, y1]);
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

  const shape: Feature | null = target.shape && /Polygon/.test(String(target.shape.type)) ? { properties: {}, geometry: target.shape } : null;
  if (shape) shape.bbox = bboxOf(shape.geometry!);
  const asCountry = /state|district|province|region|sea|strait|river|lake|mountain|island|park|reserve|city|town/i.test(kind) ? null : findCountry(name);
  const asState = asCountry ? null : findIndianState(name.replace(/\s+district$/i, ''));
  if (asCountry) {
    focusCountry = asCountry;
    box = mainBbox(asCountry);
  } else if (asState && !/district|city/i.test(kind)) {
    focusState = asState;
    box = mainBbox(asState);
  } else if (shape) {
    // a province, district, park or lake with a known outline: frame the outline with its surroundings
    const b = mainBbox(shape);
    point = Number.isFinite(target.lat) && Number.isFinite(target.lon) ? [Number(target.lon), Number(target.lat)] : [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
    const grow = Math.max(1.2, Math.max(b[2] - b[0], b[3] - b[1]) * 0.9);
    box = [b[0] - grow, b[1] - grow, b[2] + grow, b[3] + grow];
    focusCountry = countries.find(f => contains(f, point!)) || null;
  } else if (Number.isFinite(target.lat) && Number.isFinite(target.lon)) {
    point = [Number(target.lon), Number(target.lat)];
    // a named sea or gulf has its size in the data; anything else gets a span for its kind
    const sea = layer('seas').find(f => norm(String(f.properties.name || '')) === norm(name));
    let span = (SPAN_BY_KIND.find(([re]) => re.test(kind)) || [null, 6])[1] as number;
    const indiaF = countries.find(f => f.properties.a3 === 'IND');
    if (/city|town/i.test(kind) && !(indiaF && contains(indiaF, point))) span = 9;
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

  // latitude / longitude lines, under the land (they show in the sea, like an atlas)
  const step = [1, 2, 5, 10, 15, 20, 30].find(s => span / s <= 7) || 30;
  const grid: string[] = [];
  const gridLabels: string[] = [];
  const deg = (v: number, pos: string, neg: string) => `${Math.abs(v)}°${v === 0 ? '' : v > 0 ? pos : neg}`;
  for (let lon = Math.ceil(view.bounds[0] / step) * step; lon < view.bounds[2]; lon += step) {
    const x = view.x(lon);
    grid.push(`M${x.toFixed(1)} 0V${H}`);
    if (x > 40 && x < W - 90) gridLabels.push(`<text x="${x.toFixed(1)}" y="${H - 10}" font-size="13" font-weight="600" text-anchor="middle" fill="#5b7a8f">${deg(lon, 'E', 'W')}</text>`);
  }
  for (let la = Math.ceil(view.bounds[1] / step) * step; la < view.bounds[3]; la += step) {
    const y = view.y(la);
    grid.push(`M0 ${y.toFixed(1)}H${W}`);
    if (y > 30 && y < H - 40) gridLabels.push(`<text x="10" y="${(y - 5).toFixed(1)}" font-size="13" font-weight="600" fill="#5b7a8f">${deg(la, 'N', 'S')}</text>`);
  }
  parts.push(`<path d="${grid.join('')}" stroke="${COLORS.grid}" stroke-width="1" stroke-dasharray="2 5" fill="none"/>`);

  // land: each country in its own atlas colour, neighbours different
  const visible = countries.filter(f => overlaps(f.bbox!, view.bounds));
  const colourOf = new Map<Feature, string>();
  const bySize = [...visible].sort((a, b) => (b.bbox![2] - b.bbox![0]) * (b.bbox![3] - b.bbox![1]) - (a.bbox![2] - a.bbox![0]) * (a.bbox![3] - a.bbox![1]));
  for (const f of bySize) {
    const taken = new Set(bySize.filter(g => g !== f && colourOf.has(g) && overlaps(g.bbox!, f.bbox!)).map(g => colourOf.get(g)));
    const seed = [...String(f.properties.a3 || f.properties.name)].reduce((n, c) => n + c.charCodeAt(0), 0);
    let colour = PALETTE[seed % PALETTE.length];
    for (let i = 0; i < PALETTE.length && taken.has(colour); i++) colour = PALETTE[(seed + i + 1) % PALETTE.length];
    colourOf.set(f, colour);
  }
  for (const f of visible) {
    const d = pathOf(f, view);
    // the country in the news is solid amber; when a place inside it is in the news, a lighter amber
    const fill = f === focusCountry ? (point || shape ? COLORS.focusSoft : COLORS.focus) : colourOf.get(f) || COLORS.land;
    if (d) parts.push(`<path d="${d}" fill="${fill}" stroke="${COLORS.border}" stroke-width="1.3" stroke-linejoin="round"/>`);
  }

  // the place's own outline (province, district, park, lake), on top of its country
  if (shape) {
    const d = pathOf(shape, view);
    if (d) parts.push(`<path d="${d}" fill="${COLORS.focus}" fill-opacity="0.9" stroke="${COLORS.focusEdge}" stroke-width="2.6" stroke-linejoin="round"/>`);
  }

  // Indian states only when the place is in India (otherwise they only crowd the map)
  const india = countries.find(f => f.properties.a3 === 'IND');
  const focusInIndia = !!focusState || focusCountry === india || (!!point && !!india && contains(india, point)) || /^india$/i.test(String(target.country || ''));
  const showStates = focusInIndia && span < 45 && overlaps(india?.bbox || [0, 0, 0, 0], view.bounds);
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
  if (focusCountry && !point && !shape) {
    const d = pathOf(focusCountry, view);
    if (d) parts.push(`<path d="${d}" fill="none" stroke="${COLORS.focusEdge}" stroke-width="2.4" stroke-linejoin="round"/>`);
  }

  const labels = new Labels();
  labels.reserveBox(W - 92, 20, W - 8, 104); // compass
  labels.reserveBox(W - 246, H - 120, W - 8, H - 12); // legend and site name
  labels.reserveBox(8, H - 104, 330, H - 30); // scale bar
  if (shape) labels.reserveBox(W / 2 - 150, H - 50, W / 2 + 150, H - 26); // OpenStreetMap credit
  const inView = ([lon, la]: Position) => lon > view.bounds[0] && lon < view.bounds[2] && la > view.bounds[1] && la < view.bounds[3];

  // the place itself first, so nothing covers its name (a sea or gulf is named in the water, without a pin)
  const isWaterBody = /\b(sea|gulf|bay|ocean)\b/i.test(kind) || /\b(sea|gulf|bay|ocean)\b/i.test(name);
  if (point && isWaterBody) {
    const sea = layer('seas').find(f => norm(String(f.properties.name || '')) === norm(name));
    const at: Position = sea?.geometry && inView(sea.geometry.coordinates) ? sea.geometry.coordinates : point;
    labels.add(name.toUpperCase(), view.x(at[0]), view.y(at[1]), 34, { weight: 800, italic: true, fill: COLORS.sea, spacing: 6, halo: false });
  } else if (point && shape) {
    const lp = labelSpots({ ...shape, properties: { lx: point[0], ly: point[1] } }, view)[0] || point;
    labels.add(name, view.x(lp[0]), view.y(lp[1]) + 9, 26, { weight: 800, fill: COLORS.focusLabel });
  } else if (point) {
    const x = view.x(point[0]), y = view.y(point[1]);
    parts.push(`<circle cx="${x}" cy="${y}" r="13" fill="#dc2626" fill-opacity="0.22"/><circle cx="${x}" cy="${y}" r="7" fill="#dc2626" stroke="#ffffff" stroke-width="2.5"/>`);
    labels.reserve(x, y, 14);
    const placed = labels.add(name, x, y - 22, 26, { weight: 800, fill: '#991b1b' }) || labels.add(name, x, y + 42, 26, { weight: 800, fill: '#991b1b' });
    if (!placed) labels.add(name, x + 16, y + 8, 22, { weight: 800, fill: '#991b1b', anchor: 'start' });
  }

  // the highlighted Indian state's name before any city can take its place
  if (focusState) {
    const p: Position = [Number(focusState.properties.lon), Number(focusState.properties.lat)];
    const spots = [p, ...labelSpots({ ...focusState, properties: { lx: p[0], ly: p[1] } }, view)];
    for (const [lon, la] of spots) if (labels.add(String(focusState.properties.name).toUpperCase(), view.x(lon), view.y(la), 28, { weight: 800, fill: COLORS.focusLabel, spacing: 2 })) break;
  }
  // nothing else is written across the place's outline
  if (shape) {
    const b = mainBbox(shape);
    labels.reserveBox(view.x(b[0]), view.y(b[3]), view.x(b[2]), view.y(b[1]));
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
  // a country's name never covers the place's own outline
  const offShape = (p: Position) => !shape || !contains(shape, p);
  for (const { f, w } of countryLabels) {
    const focus = f === focusCountry && !point && !shape;
    const text = String(f.properties.short || f.properties.name).toUpperCase();
    const size = Math.round(Math.max(15, Math.min(focus ? 38 : 30, w / Math.max(6, text.length) / 1.1)));
    const style = { weight: focus ? 800 : 700, fill: focus ? COLORS.focusLabel : COLORS.label, spacing: size > 20 ? 3 : 1.5 };
    // the country's name never sits on the highlighted state (e.g. "INDIA" across Arunachal Pradesh)
    for (const [lon, la] of labelSpots(f, view).filter(p => (!focusState || !contains(focusState, p)) && offShape(p))) {
      if (labels.add(text, view.x(lon), view.y(la), size, style)) break;
    }
  }

  // Indian state names when the map is close in
  if (showStates && span < 25) {
    for (const f of states.filter(s => overlaps(s.bbox!, view.bounds))) {
      const p: Position = [Number(f.properties.lon), Number(f.properties.lat)];
      if (!inView(p) || !contains(f, p)) continue;
      const focus = f === focusState;
      if (focus) continue; // already named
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

  // north arrow, scale bar, legend and frame
  const compass = `<g transform="translate(${W - 52},62)"><circle r="34" fill="#ffffff" fill-opacity="0.85" stroke="#94a3b8"/><path d="M0 -26 L10 8 L0 2 L-10 8 Z" fill="#1e293b"/><text y="26" font-size="15" font-weight="800" text-anchor="middle" fill="#1e293b">N</text></g>`;
  const midLat = (view.bounds[1] + view.bounds[3]) / 2;
  const kmPerPx = ((view.bounds[2] - view.bounds[0]) * 111.32 * Math.cos((midLat * Math.PI) / 180)) / W;
  const nice = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000].reverse().find(k => k / kmPerPx <= 190) || 1;
  const barW = nice / kmPerPx;
  const scale = `<g transform="translate(28,${H - 70})"><rect x="-12" y="-26" width="${(barW + 70).toFixed(0)}" height="50" rx="8" fill="#ffffff" fill-opacity="0.88" stroke="#cbd5e1"/><rect width="${(barW / 2).toFixed(1)}" height="8" fill="#1e293b"/><rect x="${(barW / 2).toFixed(1)}" width="${(barW / 2).toFixed(1)}" height="8" fill="#ffffff" stroke="#1e293b"/><text x="0" y="-8" font-size="13" font-weight="700" fill="#1e293b">0</text><text x="${barW.toFixed(1)}" y="-8" font-size="13" font-weight="700" text-anchor="middle" fill="#1e293b">${nice} km</text><text x="${(barW + 10).toFixed(1)}" y="20" font-size="12" fill="#64748b">approx.</text></g>`;
  const legend = `<g transform="translate(${W - 238},${H - 96})"><rect width="220" height="76" rx="8" fill="#ffffff" fill-opacity="0.9" stroke="#cbd5e1"/><rect x="14" y="14" width="10" height="10" fill="#b91c1c" stroke="#ffffff" stroke-width="1.5"/><text x="32" y="24" font-size="14" font-weight="600" fill="#1e293b">National capital</text><circle cx="19" cy="42" r="4.5" fill="#ffffff" stroke="#292524" stroke-width="2"/><text x="32" y="47" font-size="14" font-weight="600" fill="#1e293b">City</text><rect x="12" y="56" width="16" height="11" rx="2" fill="${COLORS.focus}" stroke="${COLORS.focusEdge}" stroke-width="1.5"/><text x="32" y="66" font-size="14" font-weight="600" fill="#1e293b">In the news</text></g>`;
  // OpenStreetMap outlines must be credited; the credit goes on the map itself
  const osm = shape ? `<text x="${W / 2}" y="${H - 34}" font-size="12" font-weight="600" text-anchor="middle" fill="#334155" stroke="#ffffff" stroke-width="3" paint-order="stroke">Outline © OpenStreetMap contributors</text>` : '';
  const brand = `<text x="${W - 22}" y="${H - 108}" font-size="14" font-weight="800" letter-spacing="1.5" text-anchor="end" fill="#1e293b" fill-opacity="0.55">FINALATTEMPTIAS.COM</text>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${FONT}">
${parts.join('\n')}
${cityMarks.join('')}
${labels.out.join('\n')}
${gridLabels.join('')}
${compass}
${scale}
${legend}
${brand}
${osm}
<rect x="1.5" y="1.5" width="${W - 3}" height="${H - 3}" fill="none" stroke="#475569" stroke-width="3"/>
</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

type FetchJson = (url: string, timeoutMs: number) => Promise<any>;

/**
 * Where the place is: its coordinates (Wikipedia) and, for a province, district, park, lake and the like,
 * its outline (OpenStreetMap). A short name can open the wrong article ("Nyala" is an antelope), so the
 * name is tried with its country too, and coordinates are kept only when they fall in that country.
 * An outline is never taken from inside a disputed area: the country our (official India) map puts it in
 * must be the country named for it.
 */
export async function locatePlace(name: string, country: string | undefined, kind: string | undefined, fetchJson: FetchJson):
  Promise<{ lat?: number; lon?: number; shape?: { type: string; coordinates: any } | null }> {
  const n = name.replace(/\s+/g, ' ').trim();
  const k = String(kind || '');
  const homeCountry = findCountry(country) || null;
  // a sea, strait, gulf or river touches several countries: no country check
  const isWater = /sea|strait|gulf|bay|ocean|river|channel/i.test(k);
  const inHome = (lon: number, lat: number) => {
    if (!homeCountry || isWater) return true;
    const b = homeCountry.bbox!;
    return contains(homeCountry, [lon, lat]) || (lon > b[0] - 1.5 && lon < b[2] + 1.5 && lat > b[1] - 1.5 && lat < b[3] + 1.5);
  };
  const tries = Array.from(new Set([n, country && !n.toLowerCase().includes(country.toLowerCase()) ? `${n}, ${country}` : '', k && !/country/i.test(k) ? `${n} (${k})` : ''].filter(Boolean)));
  let coords: { lat: number; lon: number } | null = null;
  const found = await wikipediaCoordinatesOf(tries, fetchJson); // one request for all the names
  for (const t of tries) {
    const c = found.get(t);
    if (c && inHome(c.lon, c.lat)) { coords = c; break; }
  }

  // an outline only for places smaller than a country that our data does not already draw
  let shape: { type: string; coordinates: any } | null = null;
  const wantsShape = /province|region|district|division|governorate|county|state|oblast|prefecture|park|protected|reserve|sanctuary|wetland|ramsar|lake|island|forest/i.test(k)
    && !findCountry(n) && !findIndianState(n.replace(/\s+district$/i, ''));
  if (wantsShape) {
    try {
      const q = encodeURIComponent(country && !n.toLowerCase().includes(country.toLowerCase()) ? `${n}, ${country}` : n);
      const results = await fetchJson(`https://nominatim.openstreetmap.org/search?format=jsonv2&polygon_geojson=1&polygon_threshold=0.003&limit=5&q=${q}`, 15000);
      for (const r of Array.isArray(results) ? results : []) {
        const g = r?.geojson;
        if (!g || !/^(Multi)?Polygon$/.test(String(g.type))) continue;
        const f: Feature = { properties: {}, geometry: g };
        const b = (f.bbox = bboxOf(g));
        const spanDeg = Math.max(b[2] - b[0], b[3] - b[1]);
        if (spanDeg > 25 || spanDeg < 0.01) continue;
        const mid: Position = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
        if (coords && !(coords.lon > b[0] - 0.3 && coords.lon < b[2] + 0.3 && coords.lat > b[1] - 0.3 && coords.lat < b[3] + 0.3)) continue;
        const povCountry = layer('countries').find(c => contains(c, coords ? [coords.lon, coords.lat] : mid));
        if (homeCountry && povCountry && povCountry !== homeCountry) continue; // disputed or wrong place
        if (homeCountry) {
          const hb = homeCountry.bbox!;
          if (b[0] < hb[0] - 0.5 || b[1] < hb[1] - 0.5 || b[2] > hb[2] + 0.5 || b[3] > hb[3] + 0.5) continue;
        }
        shape = g;
        if (!coords) coords = { lon: mid[0], lat: mid[1] };
        break;
      }
    } catch {
      shape = null;
    }
  }
  return { ...(coords || {}), shape };
}

/** Coordinates of several English Wikipedia articles in one request, keyed by the title asked for. */
async function wikipediaCoordinatesOf(titles: string[], fetchJson: FetchJson): Promise<Map<string, { lat: number; lon: number }>> {
  const out = new Map<string, { lat: number; lon: number }>();
  if (!titles.length) return out;
  const api = `https://en.wikipedia.org/w/api.php?action=query&prop=coordinates&redirects=1&format=json&titles=${encodeURIComponent(titles.join('|'))}`;
  let data: any = null;
  for (let attempt = 0; attempt < 2 && !data; attempt++) {
    if (attempt) await new Promise(r => setTimeout(r, 3000)); // Wikipedia may ask to slow down
    try { data = await fetchJson(api, 12000); } catch { data = null; }
  }
  const q = data?.query || {};
  // follow "normalized" (case, underscores) and "redirects" back to the title asked for
  const back = new Map<string, string>();
  for (const t of titles) back.set(t, t);
  for (const n of q.normalized || []) if (back.has(n.from)) back.set(n.to, back.get(n.from)!);
  for (const r of q.redirects || []) if (back.has(r.from)) back.set(r.to, back.get(r.from)!);
  for (const page of Object.values(q.pages || {}) as any[]) {
    const c = page?.coordinates?.[0];
    const asked = back.get(page?.title);
    if (asked && c && Number.isFinite(c.lat) && Number.isFinite(c.lon)) out.set(asked, { lat: Number(c.lat), lon: Number(c.lon) });
  }
  return out;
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

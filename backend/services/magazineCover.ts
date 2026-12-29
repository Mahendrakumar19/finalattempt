/**
 * The picture behind the text of a magazine cover: brand colours and, when there are enough, photos of the main
 * stories in slanted strips. One picture serves the PDF and the Word file; the words on it stay real text.
 */
import sharp from 'sharp';
import type { CompilationSite } from '../db';
import { ownPicture } from './magazineContent';

/** Millimetres from the top of the page; the text of both files is placed by the same numbers. */
export const COVER = { photosTop: 119, photosHeight: 78 };
const STRIPS = 7, SLANT = 10, WIDTH = 1654, HEIGHT = 2339; // A4 at 200 dpi
export type Cover = { jpeg: Buffer; photos: boolean };

/**
 * The part of an article's cover picture that has no words. Those pictures are 1280 x 720 with the title on the left
 * and the logo at the top middle (articleCoverService.ts), so the right-hand end is clean from top to bottom.
 */
async function cleanPart(url: string): Promise<{ src: string; detail: number } | null> {
  try {
    if (!ownPicture(url)) return null;
    const res = await fetch(url, { signal: AbortSignal.timeout(20_000), redirect: 'error' });
    if (!res.ok || Number(res.headers.get('content-length') || 0) > 20_000_000) return null;
    const input = Buffer.from(await res.arrayBuffer());
    const { width = 0, height = 0 } = await sharp(input).metadata();
    if (width < 800 || Math.abs(width / height - 16 / 9) > 0.05) return null;
    const left = Math.round(width * 0.74);
    const out = await sharp(input).extract({ left, top: Math.round(height * 0.02), width: width - left, height: Math.round(height * 0.88) })
      .resize(330, 625, { fit: 'cover' }).modulate({ brightness: 1.08, saturation: 1.08 }).jpeg({ quality: 86 }).toBuffer();
    // Empty sky or water makes a dull strip; the middle of the picture is what shows
    const { entropy, sharpness } = await sharp(await sharp(out).extract({ left: 60, top: 60, width: 210, height: 500 }).toBuffer()).stats();
    return { src: `data:image/jpeg;base64,${out.toString('base64')}`, detail: entropy + Math.min(sharpness, 4) / 2 };
  } catch { return null; }
}

export async function coverPicture(site: CompilationSite, urls: string[]): Promise<Cover> {
  const wanted = [...new Set(urls)].slice(0, STRIPS + 7);
  const found = (await Promise.all(wanted.map(cleanPart))).flatMap((p, i) => (p ? [{ ...p, i }] : []));
  // The most detailed ones, in the order of the magazine
  const photos = found.sort((a, b) => b.detail - a.detail).slice(0, STRIPS).sort((a, b) => a.i - b.i).map(p => p.src);
  const { photosTop: top, photosHeight: tall } = COVER;
  const step = (210 + SLANT) / STRIPS;
  const withPhotos = photos.length === STRIPS;
  const shape = (i: number) => {
    const x = i * step + 1.1, w = step - 2.2;
    return `${x},${top} ${x + w},${top} ${x + w - SLANT},${top + tall} ${x - SLANT},${top + tall}`;
  };
  const strips = withPhotos ? `
    <defs>${photos.map((_, i) => `<clipPath id="s${i}"><polygon points="${shape(i)}"/></clipPath>`).join('')}</defs>
    ${photos.map((src, i) => `<g clip-path="url(#s${i})"><image x="${i * step - SLANT}" y="${top}" width="${step + SLANT}" height="${tall}" preserveAspectRatio="xMidYMid slice" xlink:href="${src}"/></g>`).join('')}
    <rect x="0" y="${top - 2.2}" width="210" height="1.1" fill="#F28C00"/><rect x="0" y="${top + tall + 1.1}" width="210" height="1.1" fill="#F28C00"/>` : '';
  const rings = site === 'ORBIT'
    ? '<g fill="none" stroke="#FBB12E" transform="rotate(-22 176 70)"><ellipse cx="176" cy="70" rx="78" ry="30" stroke-width="1" opacity=".55"/><ellipse cx="176" cy="70" rx="58" ry="20" stroke-width=".5" opacity=".35"/></g><circle cx="176" cy="70" r="22" fill="#24406E" opacity=".6"/>'
    : '<polygon points="210,36 210,112 150,112" fill="#F28C00"/><polygon points="210,20 210,34 144,112 131,112" fill="#FBB12E" opacity=".9"/><polygon points="210,2 210,14 124,112 116,112" fill="#24406E"/>';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 210 297">
    <defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#142C55"/><stop offset=".55" stop-color="#0C1E3B"/><stop offset="1" stop-color="#081530"/></linearGradient>
    <pattern id="dots" width="4" height="4" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".28" fill="#fff" opacity=".13"/></pattern></defs>
    <rect width="210" height="297" fill="url(#bg)"/><rect x="0" y="36" width="92" height="76" fill="url(#dots)"/>${rings}${strips}
    <rect x="0" y="259" width="210" height="22" fill="#F28C00"/></svg>`;
  return { jpeg: await sharp(Buffer.from(svg), { unlimited: true }).flatten({ background: '#0C1E3B' }).jpeg({ quality: 84 }).toBuffer(), photos: withPhotos };
}

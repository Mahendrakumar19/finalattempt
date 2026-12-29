/**
 * Puts a site's logo watermark on every page of a PDF, whether this server made the PDF or an admin uploaded it.
 * Same look as the Final Attempt current-affairs print watermark (frontend/src/app/globals.css,
 * .fixed-print-watermark): logo inside 145 x 75 mm, tilted 25 degrees, 16% opacity, over the content.
 */
import { PDFDocument, degrees } from 'pdf-lib';
import type { CompilationSite } from '../db';
import { WATERMARK_PNG } from './brandLogos';

const MM = 72 / 25.4;
const BOX_W = 145 * MM, BOX_H = 75 * MM, TILT = 25, OPACITY = 0.16;

export class PdfReadError extends Error {}

export async function watermarkPdf(input: Buffer, site: CompilationSite): Promise<{ buffer: Buffer; pages: number }> {
  let doc: PDFDocument;
  let pages: ReturnType<PDFDocument['getPages']>;
  try {
    doc = await PDFDocument.load(input);
    pages = doc.getPages(); // a damaged file can load and fail only here
  } catch (e: any) {
    throw new PdfReadError(/encrypt/i.test(String(e?.message))
      ? 'This PDF is locked (password or copy protection). Save it again without protection, then upload it.'
      : 'This file could not be read as a PDF.');
  }
  if (!pages.length) throw new PdfReadError('This PDF has no pages.');
  const logo = await doc.embedPng(Buffer.from(WATERMARK_PNG[site], 'base64'));

  for (const page of pages) {
    const box = page.getCropBox();
    // A page can be stored sideways and turned by the reader's PDF app; tilt the logo as the reader sees it
    const turn = ((page.getRotation().angle % 360) + 360) % 360;
    const seenW = turn % 180 ? box.height : box.width;
    const seenH = turn % 180 ? box.width : box.height;
    const fit = Math.min(1, seenW * 0.8 / BOX_W, seenH * 0.8 / BOX_H);
    const { width: w, height: h } = logo.scaleToFit(BOX_W * fit, BOX_H * fit);
    const a = (TILT + turn) * Math.PI / 180;
    page.drawImage(logo, {
      // drawImage turns the picture around its bottom-left corner; this keeps its middle on the middle of the page
      x: box.x + box.width / 2 - (w / 2) * Math.cos(a) + (h / 2) * Math.sin(a),
      y: box.y + box.height / 2 - (w / 2) * Math.sin(a) - (h / 2) * Math.cos(a),
      width: w, height: h, rotate: degrees(TILT + turn), opacity: OPACITY,
    });
  }
  return { buffer: Buffer.from(await doc.save()), pages: pages.length };
}

/**
 * The Word file of a compilation: the same magazine as the PDF (compilationPdfRender.ts), made of real Word text,
 * tables and pictures, so an admin can edit all of it. It has no watermark: the PDF saved from it gets one on upload.
 */
import * as cheerio from 'cheerio';
import fs from 'fs';
import path from 'path';
import {
  AlignmentType, Bookmark, BorderStyle, ColumnBreak, Document, ExternalHyperlink, Footer, Header, HeadingLevel, HeightRule, HorizontalPositionAlign, HorizontalPositionRelativeFrom,
  ImageRun, ImportedXmlComponent, InternalHyperlink, ISectionOptions, LevelFormat, LineRuleType, Packer, PageNumber, Paragraph,
  ParagraphChild, RelativeHorizontalPosition, SectionType, ShadingType, SimpleField, Tab, Table, TableAnchorType, TableCell, TableLayoutType, TableRow,
  TabStopType, TextRun, TextWrappingSide, TextWrappingType, VerticalAlign, VerticalPositionRelativeFrom, WidthType,
} from 'docx';
import type { CompilationSite } from '../db';
import { COVER_LOGO_PNG } from './brandLogos';
import { DIGEST } from './magazinePlan';
import { COVER, Cover } from './magazineCover';
import { BOOK_TEXT, BookChapter, Entry, PdfLang, SITE_HOST, SITE_NAME, Story, bookChapters, coverNumbers, factSection, guideRows, leadEntries, mapSection, periodLabel, trackerRows } from './compilationPdfRender';
import type { MonthMaps } from './compilationMaps';
import { KIND_COLOR } from './monthMap';

type Style = { bold?: boolean; italics?: boolean; superScript?: boolean; subScript?: boolean; color?: string; size?: number };
type Block = Paragraph | Table;

const NAVY = '0C1E3B', ORANGE = 'F28C00', GOLD = 'FBB12E', RUST = 'A85B00', GREY = '5A6072';
/** Word measures in twentieths of a point. */
const mm = (n: number) => Math.round(n * 1440 / 25.4);
const PAGE_W = mm(182), GAP = mm(8), COLUMN_W = Math.floor((PAGE_W - GAP) / 2);

const BLOCKS = new Set(['p', 'div', 'section', 'article', 'header', 'footer', 'aside', 'main', 'figure', 'figcaption', 'blockquote', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'table', 'hr', 'pre', 'dl', 'dt', 'dd']);
// Control characters are not allowed in a Word file and would stop it from opening
const text = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '').replace(/\s+/g, ' ');

const line = (color: string, size = 4, space = 0) => ({ style: BorderStyle.SINGLE, size, color, space });
const NONE = { style: BorderStyle.NONE, size: 0, color: 'auto' };
const NO_LINES = { top: NONE, bottom: NONE, left: NONE, right: NONE, insideHorizontal: NONE, insideVertical: NONE };
const box = (color: string) => ({ top: line(color), bottom: line(color), left: line(color), right: line(color) });
const fill = (color: string) => ({ type: ShadingType.CLEAR, color: 'auto', fill: color });
/** Word joins tables that touch, and wants a paragraph at the end of every cell. */
const gap = (points = 4) => new Paragraph({ spacing: { before: 0, after: 0, line: points * 20, lineRule: LineRuleType.EXACT }, children: [] });

/** The strip behind a heading inside an article. */
const SUBHEAD = { shading: fill('F1F5FB'), indent: { left: 110 }, border: { left: line(ORANGE, 24, 5) }, spacing: { before: 130, after: 70, line: 264 } };

/** Carries on below a picture that text was flowing around. */
const belowPicture = () => {
  const run = ImportedXmlComponent.fromXmlString('<w:r xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:br w:type="textWrapping" w:clear="all"/></w:r>');
  return new Paragraph({ spacing: { before: 0, after: 0, line: 20, lineRule: LineRuleType.EXACT }, children: [run as any] });
};

function table(widths: number[], rows: TableRow[], more: object = {}): Table {
  return new Table({ width: { size: widths.reduce((a, b) => a + b, 0), type: WidthType.DXA }, columnWidths: widths, layout: TableLayoutType.FIXED, borders: NO_LINES, rows, ...more });
}

/** One framed, coloured box around some blocks. */
function framed(width: number, blocks: Block[], color: string, border: string, whole: boolean): Table {
  if (!(blocks[blocks.length - 1] instanceof Paragraph)) blocks.push(gap(2));
  return table([width], [new TableRow({ cantSplit: whole, children: [new TableCell({
    width: { size: width, type: WidthType.DXA }, shading: fill(color), borders: box(border), margins: { top: mm(2), bottom: mm(1.5), left: mm(4), right: mm(4) }, children: blocks,
  })] })]);
}

/** Width and height written in a JPEG's frame header. */
function jpegSize(b: Buffer): { width: number; height: number } | null {
  for (let i = 2; i + 9 < b.length && b[i] === 0xFF; i += 2 + b.readUInt16BE(i + 2)) {
    if (b[i + 1] >= 0xC0 && b[i + 1] <= 0xC2) return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
  }
  return null;
}

/** A map or figure already embedded in the HTML as a JPEG, with its caption, to fit a frame of the given width. */
function pictureLines(html: string, frame: number, tallest = 302): Paragraph[] | null {
  const $ = cheerio.load(html);
  const m = /^data:image\/jpeg;base64,(.+)$/.exec($('img').attr('src') || '');
  const data = m && Buffer.from(m[1], 'base64');
  const size = data && jpegSize(data);
  if (!data || !size) return null;
  const caption = text($('figcaption').text()).trim();
  const scale = Math.min((frame - mm(2.5)) / 15 / size.width, tallest / size.height); // pixels; 302 is 80 mm
  const line = { before: 0, after: 20, line: 240 };
  return [
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: line, children: [new ImageRun({ type: 'jpg', data, transformation: { width: Math.round(size.width * scale), height: Math.round(size.height * scale) } })] }),
    ...(caption ? [new Paragraph({ alignment: AlignmentType.CENTER, spacing: line, children: [new TextRun({ text: caption, size: 15, color: GREY })] })] : []),
  ];
}

const pictureCell = (width: number, children: Paragraph[]) =>
  new TableCell({ width: { size: width, type: WidthType.DXA }, borders: box('CBD5E1'), margins: { top: mm(1), bottom: mm(0.5), left: mm(1), right: mm(1) }, children });

/** A picture with the text flowing around its left side, as in the PDF. */
function sidePicture(html: string, room: number): Table | null {
  const frame = Math.round(room * 0.4);
  const lines = pictureLines(html, frame);
  return lines && table([frame], [new TableRow({ cantSplit: true, children: [pictureCell(frame, lines)] })], { float: {
    horizontalAnchor: TableAnchorType.TEXT, relativeHorizontalPosition: RelativeHorizontalPosition.RIGHT, verticalAnchor: TableAnchorType.TEXT, absoluteVerticalPosition: mm(1),
    leftFromText: mm(5), rightFromText: 0, topFromText: 0, bottomFromText: mm(3),
  } });
}

/** The QR code of a topic's quiz, at the right of its heading. It stands inside the heading's paragraph, so that Word can never leave the two on different pages. */
function quizCode(quiz: { url: string; png: string }, millimetres: number): ParagraphChild {
  const side = Math.round(millimetres * 96 / 25.4), emu = (n: number) => Math.round(n * 36000);
  return new ExternalHyperlink({ link: quiz.url, children: [new ImageRun({
    type: 'png', data: Buffer.from(quiz.png, 'base64'), transformation: { width: side, height: side },
    floating: {
      horizontalPosition: { relative: HorizontalPositionRelativeFrom.COLUMN, align: HorizontalPositionAlign.RIGHT }, verticalPosition: { relative: VerticalPositionRelativeFrom.PARAGRAPH, offset: 0 },
      wrap: { type: TextWrappingType.SQUARE, side: TextWrappingSide.LEFT }, margins: { left: emu(3), right: 0, top: 0, bottom: emu(1) }, allowOverlap: false,
    },
  })] });
}

/** A place in the news: its map, and the text beside it. Word cannot keep bullets in line around a picture on their left. */
function mapAndText(map: string, blocks: (width: number) => Block[]): Block[] {
  const left = Math.round(PAGE_W * 0.46), space = mm(5), right = PAGE_W - left - space;
  const lines = map ? pictureLines(map, left) : null;
  if (!lines) return blocks(PAGE_W);
  const beside = blocks(right);
  if (!(beside[beside.length - 1] instanceof Paragraph)) beside.push(gap(2));
  const outer = table([left], [new TableRow({ children: [pictureCell(left, lines)] })]);
  const plain = (width: number, children: Block[]) => new TableCell({ width: { size: width, type: WidthType.DXA }, margins: { top: 0, bottom: 0, left: 0, right: 0 }, children });
  return [table([left, space, right], [new TableRow({ cantSplit: true, children: [plain(left, [outer, gap(2)]), plain(space, [gap(2)]), plain(right, beside)] })]), gap(4)];
}

/** Article HTML as Word paragraphs, lists, tables, boxes, figures and pictures. `size` is the text size in half-points; `beside`
 * says that the text starts next to a floating picture or code. */
export function htmlToBlocks(html: string, nextList: () => number, width = PAGE_W, size?: number, beside = false): Block[] {
  const $ = cheerio.load(`<body>${html}</body>`);
  const out: Block[] = [];
  let boxed = false; // headings inside a box have no strip of their own
  const below = (target: Block[]) => { if (beside) target.push(belowPicture()); beside = false; };

  const inline = (nodes: any[], style: Style): ParagraphChild[] => nodes.flatMap((n): ParagraphChild[] => {
    if (n.type === 'text') { const t = text(n.data); return t ? [new TextRun({ text: t, ...style })] : []; }
    if (n.type !== 'tag') return [];
    const kids = n.children || [];
    switch (n.name) {
      case 'br': return [new TextRun({ break: 1 })];
      case 'strong': case 'b': return inline(kids, { ...style, bold: true });
      case 'em': case 'i': return inline(kids, { ...style, italics: true });
      case 'sup': return inline(kids, { ...style, superScript: true });
      case 'sub': return inline(kids, { ...style, subScript: true });
      case 'a': {
        const link = String(n.attribs?.href || '');
        return /^https?:\/\//i.test(link) ? [new ExternalHyperlink({ link, children: inline(kids, style) })] : inline(kids, style);
      }
      default: return inline(kids, style);
    }
  });

  /** Splits mixed content into blocks: loose text around block elements becomes its own paragraphs. */
  const walk = (nodes: any[], style: Style, para: any, list: { level: number; ref: string; instance: number } | null, target: Block[], room: number) => {
    let loose: any[] = [];
    let first = true;
    const flush = () => {
      const children = inline(loose, style);
      const hasText = loose.some(n => $(n).text().trim());
      // Word stretches a line that ends in a line break when the text is justified
      const broken = loose.some(n => n.name === 'br' || $(n).find('br').length) ? { alignment: AlignmentType.LEFT } : {};
      loose = [];
      if (!hasText) return;
      // Only the first paragraph of a list item carries the bullet or number
      const listProps = list ? (first ? { numbering: { reference: list.ref, level: list.level, instance: list.instance } } : { indent: { left: 284 * (list.level + 1) } }) : {};
      first = false;
      target.push(new Paragraph({ spacing: { after: 68 }, ...broken, ...para, ...listProps, children }));
    };
    for (const n of nodes) {
      if (n.type === 'tag' && (n.name === 'img' || $(n).is('figure.fa-pic'))) {
        if ($(n).is('.fa-pib')) { // an infographic has small text, so it stands on its own and is wide
          const frame = Math.round(room * 0.66), lines = pictureLines($.html(n), frame, 360);
          if (lines) { flush(); below(target); target.push(gap(5), new Table({ width: { size: frame, type: WidthType.DXA }, columnWidths: [frame], alignment: AlignmentType.CENTER, rows: [new TableRow({ cantSplit: true, children: [pictureCell(frame, lines)] })] }), gap(6)); }
          continue;
        }
        const picture = sidePicture($.html(n), room);
        if (picture) { flush(); below(target); target.push(picture); beside = true; }
        continue;
      }
      const isBlock = n.type === 'tag' && (BLOCKS.has(n.name) || $(n).find([...BLOCKS].join(',')).length > 0);
      if (!isBlock) { if (n.type === 'text' || n.type === 'tag') loose.push(n); continue; }
      flush();
      const kids = n.children || [];
      if (/^h[1-6]$/.test(n.name)) walk(kids, style, boxed ? { heading: HeadingLevel.HEADING_4 } : { heading: HeadingLevel.HEADING_4, ...SUBHEAD }, null, target, room);
      else if ($(n).is('aside,.fa-box')) {
        const inside: Block[] = [];
        below(target);
        boxed = true;
        walk(kids, style, {}, null, inside, room - mm(8));
        boxed = false;
        if (inside.length) target.push(gap(5), framed(room, inside, 'FFF6E6', 'EBC98F', false), gap(6));
      } else if ($(n).is('figure.fa-fig')) {
        below(target);
        target.push(gap(5), figure(n, style, room), gap(6));
      }
      else if (n.name === 'ul' || n.name === 'ol') {
        const next = { level: Math.min(list ? list.level + 1 : 0, 3), ref: n.name === 'ol' ? 'numbers' : 'bullets', instance: n.name === 'ol' || !list ? nextList() : list.instance };
        for (const li of kids) if (li.type === 'tag') walk(li.name === 'li' ? li.children : [li], style, { spacing: { after: 34 } }, next, target, room);
      } else if (n.name === 'table') {
        const made = toTable(n, style, room);
        if (made) { below(target); target.push(gap(4), made, gap(6)); }
      } else if ($(n).is('p.fa-key')) walk(kids, { ...style, bold: true, color: NAVY, size: 26 }, { keepLines: true, indent: { left: 200 }, border: { left: line(ORANGE, 36, 8) }, spacing: { before: 110, after: 160, line: 290 } }, null, target, room);
      else if (n.name === 'blockquote') walk(kids, { ...style, italics: true }, { ...para, indent: { left: 284 } }, null, target, room);
      else if (n.name !== 'hr') walk(kids, style, list && !first ? { ...para, indent: { left: 284 * (list.level + 1) } } : para, list && first ? list : null, target, room);
      if (list) first = first && !$(n).text().trim();
    }
    flush();
  };

  /** Key numbers, steps, timelines and groups: a caption over a row or two of white cards. */
  const figure = (n: any, style: Style, room: number): Table => {
    const inner = room - mm(8);
    const blocks: Block[] = [];
    const caption = text($(n).children('figcaption').text()).trim();
    if (caption) blocks.push(new Paragraph({ keepNext: true, spacing: { before: 0, after: 130 }, shading: fill('1D3A6E'), border: { top: line('1D3A6E', 4, 3), bottom: line('1D3A6E', 4, 3) }, children: [new TextRun({ text: ` ${caption}`, bold: true, color: 'FFFFFF', size: 19 })] }));
    const list = $(n).children('.fa-stats,.fa-flow,.fa-timeline,.fa-tree').first();
    const items = list.children('li').toArray();
    if (!items.length) walk((n.children || []).filter((x: any) => x.name !== 'figcaption'), style, {}, null, blocks, inner);
    else {
      const kind = list.attr('class') || '';
      const flow = kind.includes('fa-flow'), stats = kind.includes('fa-stats'), tree = kind.includes('fa-tree');
      const perRow = tree ? 2 : items.length <= 4 ? items.length : Math.ceil(items.length / Math.ceil(items.length / 4));
      const space = mm(flow ? 6 : 2.5);
      const card = Math.floor((inner - space * (perRow - 1)) / perRow);
      const widths = Array.from({ length: perRow * 2 - 1 }, (_, i) => (i % 2 ? space : card));
      const small = { ...style, size: 17 };
      const cell = (item: any, span: number, step: number) => {
        const inside: Block[] = [];
        const bold = $(item).children('b,strong').first();
        const label = text(bold.text()).trim();
        if (label) inside.push(new Paragraph({ spacing: { before: 0, after: 20, line: 250 }, children: [...(flow ? [new TextRun({ text: `${step}. `, bold: true, color: RUST, size: 19 })] : []), new TextRun({ text: label, bold: true, color: NAVY, size: stats ? 26 : 19 })] }));
        const rest = (item.children || []).filter((x: any) => x !== bold[0] && x.name !== 'br');
        const size = card * (span + 1) / 2 + space * (span - 1) / 2;
        walk(rest, stats ? { ...small, color: '4A5166' } : small, { spacing: { before: 0, after: 20, line: 250 } }, null, inside, size - mm(5));
        if (!(inside[inside.length - 1] instanceof Paragraph)) inside.push(gap(2));
        const top = kind.includes('fa-timeline') ? line(ORANGE, 24) : tree ? line(NAVY, 24) : line('D5DDEC');
        return new TableCell({
          columnSpan: span, width: { size, type: WidthType.DXA }, shading: fill(flow ? 'FFF6E6' : 'FFFFFF'), borders: flow ? box(ORANGE) : { ...box('D5DDEC'), top },
          margins: { top: mm(1.6), bottom: mm(1.2), left: mm(2.5), right: mm(2.5) }, children: inside,
        });
      };
      for (let i = 0; i < items.length; i += perRow) {
        const row = items.slice(i, i + perRow);
        const cells: TableCell[] = [];
        row.forEach((item, k) => {
          // The last card fills the rest of its row
          cells.push(cell(item, k === row.length - 1 ? (perRow - k) * 2 - 1 : 1, i + k + 1));
          if (k < row.length - 1) cells.push(new TableCell({
            width: { size: space, type: WidthType.DXA }, verticalAlign: VerticalAlign.CENTER, margins: { left: 0, right: 0 },
            children: [flow ? new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 0, after: 0 }, children: [new TextRun({ text: '→', bold: true, color: RUST, size: 24 })] }) : gap(2)],
          }));
        });
        if (i) blocks.push(gap(6));
        blocks.push(table(widths, [new TableRow({ cantSplit: true, children: cells })]));
      }
    }
    return framed(room, blocks, 'F6F9FD', 'C6D2E8', true);
  };

  const toTable = (n: any, style: Style, room: number): Table | null => {
    const rows = $(n).find('tr').toArray().filter(tr => $(tr).closest('table').is(n));
    const number = (cell: any, name: string) => Math.max(1, Math.min(50, parseInt($(cell).attr(name) || '1', 10) || 1));
    const cellsOf = (tr: any) => $(tr).children('td,th').toArray();
    // Cells of earlier rows can reach down into a row, so count the columns on a grid
    const taken: boolean[][] = rows.map(() => []);
    let cols = 0;
    rows.forEach((tr, y) => cellsOf(tr).forEach(cell => {
      let x = 0;
      while (taken[y][x]) x++;
      for (let j = y; j < Math.min(rows.length, y + number(cell, 'rowspan')); j++) for (let i = x; i < x + number(cell, 'colspan'); i++) taken[j][i] = true;
      cols = Math.max(cols, x + number(cell, 'colspan'));
    }));
    if (!cols) return null;
    // Columns with more text get more room
    const weight = Array(cols).fill(8);
    for (const tr of rows) if (cellsOf(tr).length === cols) cellsOf(tr).forEach((cell, i) => { weight[i] = Math.max(weight[i], Math.min(60, $(cell).text().trim().length)); });
    const total = weight.reduce((x, y) => x + Math.sqrt(y), 0);
    const widths = weight.map(w => Math.floor(room * Math.sqrt(w) / total));
    const border = line('C6D2E8');
    return table(widths, rows.filter(tr => cellsOf(tr).length).map((tr, y) => new TableRow({
      cantSplit: true, tableHeader: y === 0 && cellsOf(tr).every((c: any) => c.name === 'th' && number(c, 'rowspan') === 1),
      children: cellsOf(tr).map((cell: any) => {
        const blocks: Block[] = [];
        const th = cell.name === 'th';
        walk(cell.children as any[], { ...style, size: 17, ...(th ? { bold: true, color: 'FFFFFF' } : {}) }, { spacing: { before: 0, after: 20, line: 252 } }, null, blocks, Math.floor(room / cols) - mm(4));
        if (!(blocks[blocks.length - 1] instanceof Paragraph)) blocks.push(gap(2));
        return new TableCell({
          columnSpan: number(cell, 'colspan'), rowSpan: Math.min(number(cell, 'rowspan'), rows.length - y),
          margins: { top: mm(1), bottom: mm(0.7), left: mm(2), right: mm(2) }, shading: fill(th ? NAVY : 'FFFFFF'), children: blocks,
        });
      }),
    })), { borders: { ...box('C6D2E8'), insideHorizontal: border, insideVertical: border } });
  };

  walk($('body').contents().toArray() as any[], size ? { size } : {}, {}, null, out, width);
  below(out);
  return out;
}

// ─────────────────────────── The magazine ────────────────────────────────────

const px = (millimetres: number) => Math.round(millimetres * 96 / 25.4);

/** Poppins inside the file, so it shows on a computer that does not have it. tsc does not copy fonts into dist/. */
const poppins = (() => {
  let files: { regular: Buffer; bold: Buffer } | null | undefined;
  return () => {
    if (files === undefined) {
      const dir = [path.join(__dirname, '..', 'assets', 'fonts'), path.join(__dirname, '..', '..', '..', 'assets', 'fonts'), path.join(process.cwd(), 'assets', 'fonts'), path.join(process.cwd(), 'backend', 'assets', 'fonts')]
        .find(d => fs.existsSync(path.join(d, 'Poppins-Regular.ttf')) && fs.existsSync(path.join(d, 'Poppins-Bold.ttf')));
      files = dir ? { regular: fs.readFileSync(path.join(dir, 'Poppins-Regular.ttf')), bold: fs.readFileSync(path.join(dir, 'Poppins-Bold.ttf')) } : null;
    }
    return files;
  };
})();

function coverPage(site: CompilationSite, lang: PdfLang, type: string, label: string, chapters: BookChapter[], art: Cover | null): Block[] {
  const t = BOOK_TEXT[lang];
  const width = PAGE_W;
  const cell = (size: number, children: Paragraph[], more: object = {}) => new TableCell({ width: { size, type: WidthType.DXA }, verticalAlign: VerticalAlign.CENTER, margins: { left: 0, right: 0 }, children, ...more });
  const run = (words: string, size: number, color: string, bold = true) => new TextRun({ text: words, size, color, bold });
  const para = (children: ParagraphChild[], more: object = {}) => new Paragraph({ spacing: { before: 0, after: 0, line: 240 }, ...more, children });
  // Without the picture white words would stand on white paper
  const onPaper = !art;
  const white = onPaper ? NAVY : 'FFFFFF', gold = onPaper ? RUST : GOLD, soft = onPaper ? GREY : 'C9CEDF';
  const at = (top: number) => ({ float: { horizontalAnchor: TableAnchorType.MARGIN, relativeHorizontalPosition: RelativeHorizontalPosition.LEFT, verticalAnchor: TableAnchorType.PAGE, absoluteVerticalPosition: mm(top) } });
  const brand = site === 'FA' && !onPaper
    ? para([new ImageRun({ type: 'png', data: Buffer.from(COVER_LOGO_PNG, 'base64'), transformation: { width: px(13 * 900 / 121), height: px(13) } })])
    : site === 'FA' ? para([run('Final Attempt', 48, NAVY)]) : para([run('orbit', 52, white), run('360', 52, gold), run('.in', 52, white)]);
  const left = mm(112), when = width - left;
  const half = mm(87), space = width - half * 2;

  const lead = art?.photos ? leadEntries(chapters) : [];
  const listed: [string, string][] = lead.length ? lead.map(e => [e.no, e.title]) : chapters.map(ch => [ch.no, ch.name]);
  const size = lead.length ? 18 : 24, padding = lead.length ? 1.4 : 2.6;
  const item = (x?: [string, string]) => cell(half, [x
    ? new Paragraph({ spacing: { before: 0, after: 0, line: 250 }, tabStops: [{ type: TabStopType.LEFT, position: mm(10) }], indent: { left: mm(10), hanging: mm(10) }, children: [run(x[0], size, gold), new TextRun({ children: [new Tab(), text(x[1])], bold: true, color: white, size })] })
    : gap()], { verticalAlign: VerticalAlign.TOP, margins: { top: mm(padding), bottom: mm(padding), left: 0, right: 0 }, ...(x ? { borders: { top: line('3A4A70', 6), bottom: NONE, left: NONE, right: NONE } } : {}) });
  const rows: TableRow[] = [];
  if (lead.length) rows.push(new TableRow({ children: [cell(width, [para([run(t.issue, 24, gold)], { spacing: { before: 0, after: 60, line: 240 } })], { columnSpan: 3 })] }));
  for (let i = 0; i < listed.length; i += 2) rows.push(new TableRow({ children: [item(listed[i]), cell(space, [gap()]), item(listed[i + 1])] }));

  const numbers = coverNumbers(lang, chapters);
  const share = Math.floor(width / numbers.length);
  return [
    new Paragraph({ spacing: { before: 0, after: 0, line: 20, lineRule: LineRuleType.EXACT }, children: art ? [new ImageRun({
      type: 'jpg', data: art.jpeg, transformation: { width: px(210) + 1, height: px(297) + 1 },
      floating: {
        horizontalPosition: { relative: HorizontalPositionRelativeFrom.PAGE, offset: 0 }, verticalPosition: { relative: VerticalPositionRelativeFrom.PAGE, offset: 0 },
        behindDocument: true, allowOverlap: true, lockAnchor: true,
      },
    })] : [] }),
    table([left, when], [new TableRow({ height: { value: mm(13), rule: HeightRule.ATLEAST }, children: [
      cell(left, [brand]), cell(when, label.split(/(?<=–) /).map(part => para([run(part, 24, NAVY)], { alignment: AlignmentType.CENTER })), { shading: fill(ORANGE), margins: { top: mm(1.5), bottom: mm(1.5), left: mm(3), right: mm(3) } }),
    ] })]),
    para([new TextRun({ text: `\u00A0${t.kinds[type] || type}\u00A0`, size: 28, bold: true, color: NAVY, shading: fill(GOLD) })], { spacing: { before: mm(12), after: mm(3), line: 240 } }),
    // A title style of its own keeps the cover out of the list of headings
    new Paragraph({ heading: HeadingLevel.TITLE, indent: { right: mm(30) }, children: [new TextRun({ text: t.title, color: white })] }),
    para([run(t.for, 23, white)]),
    ...(numbers.length ? [table(numbers.map(() => share), [new TableRow({ height: { value: mm(22), rule: HeightRule.EXACT }, children: numbers.map(([n, name], i) => cell(share, [
      para([run(String(n), 38, NAVY)], { alignment: AlignmentType.CENTER, spacing: { before: 0, after: 0, line: 200 } }), para([run(name, 18, NAVY)], { alignment: AlignmentType.CENTER, spacing: { before: 0, after: 0, line: 220 } }),
    ], i ? { borders: { left: line(NAVY, 6), top: NONE, bottom: NONE, right: NONE } } : {})) })], at(259))] : []),
    gap(1),
    table([half, space, half], rows, at(lead.length ? COVER.photosTop + COVER.photosHeight + 5 : 122)),
    gap(1),
    table([mm(55), width - mm(55)], [new TableRow({ children: [
      cell(mm(55), [para([run(site === 'FA' ? SITE_HOST.FA : t.initiative, 17, soft, false)])]), cell(width - mm(55), [para([run(t.free, 17, soft, false)], { alignment: AlignmentType.RIGHT })]),
    ] })], at(284.5)),
    gap(1),
  ];
}

/** Word allows letters, digits and underscores in a bookmark. */
const mark = (id: string) => id.replace(/[^A-Za-z0-9]/g, '_');

/** A heading with its number in front, on a coloured band where the PDF has one. */
function heading(level: typeof HeadingLevel.HEADING_1 | typeof HeadingLevel.HEADING_2 | typeof HeadingLevel.HEADING_3, id: string, no: string, title: string, code?: ParagraphChild): Paragraph {
  const [band, number, tab, pad] = level === HeadingLevel.HEADING_1 ? [NAVY, GOLD, 13, 7] : level === HeadingLevel.HEADING_2 ? ['E8EEF8', RUST, 14, 4] : ['', RUST, 13, 0];
  const edge = pad * 20; // the band reaches out by its padding, so the text moves in by the same
  return new Paragraph({
    heading: level, tabStops: [{ type: TabStopType.LEFT, position: edge + mm(tab) }],
    indent: { left: edge + mm(tab), right: edge, hanging: mm(tab) },
    ...(band ? { shading: fill(band), border: { top: line(band, 4, pad), bottom: line(band, 4, pad), left: line(band, 4, pad), right: line(band, 4, pad) } } : { border: { bottom: line('C6D2E8', 6, 2) } }),
    children: [...(code ? [code] : []), new Bookmark({ id: mark(id), children: [new TextRun({ text: no, color: number }), new TextRun({ children: [new Tab(), text(title)] })] })],
  });
}

export async function compilationDocx(site: CompilationSite, lang: PdfLang, c: { type: string; periodKey: string; fromDate: string; toDate: string; facts?: { en: string; hi: string }[]; maps?: MonthMaps | null }, stories: Story[], art: Cover | null = null): Promise<Buffer> {
  const t = BOOK_TEXT[lang];
  const files = poppins();
  const font = files ? 'Poppins' : lang === 'hi' ? 'Nirmala UI' : 'Segoe UI';
  const label = periodLabel(lang, c);
  const chapters = bookChapters(lang, stories);
  let lists = 0;
  const nextList = () => ++lists;
  const only = (e: Entry) => (e.story?.englishOnly && t.englishOnly ? ` ${t.englishOnly}` : '');

  const contentsLine = (kind: 'ch' | 'ar' | 'sh', id: string, no: string, title: string) => {
    const at = mm({ ch: 9, ar: 9, sh: 17 }[kind]);
    return new Paragraph({
      style: `contents-${kind}`, keepNext: kind === 'ch', keepLines: true, spacing: kind === 'ch' ? { before: 150, after: 50, line: 252 } : { before: 0, after: 34, line: 246 },
      indent: { left: at, hanging: kind === 'sh' ? mm(13) : at, right: mm(9) },
      tabStops: [{ type: TabStopType.LEFT, position: at }, { type: TabStopType.RIGHT, position: COLUMN_W }],
      ...(kind === 'ch' ? { border: { bottom: line(ORANGE, 6, 2) } } : {}),
      children: [new InternalHyperlink({ anchor: mark(id), children: [
        // Only Word knows its pages. It fills the numbers in when the file is saved as PDF or printed; asking it to do
        // so on opening brings up a question and gives 1 everywhere.
        new TextRun({ children: [no, new Tab(), text(title), new Tab()] }), new SimpleField(`PAGEREF ${mark(id)} \\h`, '–'),
      ] })],
    });
  };
  const facts = factSection(lang, c), maps = mapSection(lang, c);
  const contents = [...(facts ? [contentsLine('ch', facts.id, '', facts.name)] : []), ...chapters.flatMap(ch => [
    contentsLine('ch', ch.id, ch.no, ch.name),
    ...ch.full.map(e => contentsLine('ar', e.id, e.no, e.title + only(e))),
    ...(ch.shortsNo && ch.shorts.length ? [contentsLine('ar', `s-${ch.no}`, ch.shortsNo, t.shorts)] : []),
    ...(c.type === 'YEARLY' ? [] : ch.shorts.map(e => contentsLine('sh', e.id, e.no, e.title + only(e)))),
  ]), ...(maps ? [contentsLine('ch', maps.id, '', maps.name)] : [])];

  const guide = framed(PAGE_W, [
    new Paragraph({ spacing: { before: 0, after: 60 }, children: [new TextRun({ text: t.guide, bold: true, color: NAVY, size: 22 })] }),
    ...guideRows(lang, chapters).map(([a, b]) => new Paragraph({
      spacing: { before: 0, after: 30 }, tabStops: [{ type: TabStopType.LEFT, position: mm(38) }], indent: { left: mm(38), hanging: mm(38) },
      children: [new TextRun({ text: a, bold: true }), new TextRun({ children: [new Tab(), b] })],
    })),
  ], 'FFF6E6', 'FFF6E6', true);

  const sourceName = (s: Story, after: boolean) => (s.source ? [new TextRun({ text: `${after ? '   ' : ''}${t.source}: ${text(s.source)}`, color: GREY, size: 16 })] : []);

  // A box for each chapter to tick after reading it, solving its questions and revising it
  const first = PAGE_W - mm(24) * 4;
  const cell = (words: string, width: number, head: boolean, middle: boolean) => new TableCell({
    width: { size: width, type: WidthType.DXA }, verticalAlign: VerticalAlign.CENTER, shading: fill(head ? NAVY : 'FFFFFF'), margins: { top: mm(1.4), bottom: mm(1.2), left: mm(2.5), right: mm(2.5) },
    children: [new Paragraph({ alignment: middle ? AlignmentType.CENTER : AlignmentType.LEFT, spacing: { before: 0, after: 0, line: 250 }, children: [words === '☐' ? new TextRun({ text: words, size: 26, color: NAVY, font: 'Segoe UI Symbol' }) : new TextRun({ text: words, bold: head || !middle, color: head ? 'FFFFFF' : '1A1F2E', size: 17 })] })],
  });
  const tracker: Block[] = [
    new Paragraph({ keepNext: true, pageBreakBefore: true, spacing: { before: 0, after: 110 }, children: [new TextRun({ text: t.trackers[c.type] || t.trackers.MONTHLY, bold: true, color: NAVY, size: 26 })] }),
    table([first, ...Array(4).fill(mm(24))], [t.tracker, ...trackerRows(lang, c, chapters).map(r => [`${r.no ? `${r.no}. ` : ''}${text(r.name)}`, String(r.count), '☐', '☐', '☐'])].map((row, y) => new TableRow({
      cantSplit: true, tableHeader: y === 0, children: row.map((words, x) => cell(words, x ? mm(24) : first, y === 0, x > 0)),
    })), { borders: { ...box('C6D2E8'), insideHorizontal: line('C6D2E8'), insideVertical: line('C6D2E8') } }),
  ];

  const article = (ch: BookChapter, e: Entry): Block[] => {
    const s = e.story!;
    const place = ch.key === 'PLACES';
    const labels = [!place && s.state && (t.states[s.state] || s.state), ...s.labels].filter(Boolean) as string[];
    return [
      heading(HeadingLevel.HEADING_2, e.id, e.no, e.title, s.quiz ? quizCode(s.quiz, 19) : undefined),
      ...(labels.length || s.source ? [new Paragraph({ keepNext: true, spacing: { before: 0, after: 80 }, children: [...labels.flatMap((x, i) => [
        ...(i ? [new TextRun('   ')] : []), new TextRun({ text: `\u00A0${text(x)}\u00A0`, bold: true, color: RUST, size: 16, border: line('E9B667', 4, 1) }),
      ]), ...sourceName(s, labels.length > 0)] })] : []),
      ...(s.quiz ? [new Paragraph({ keepNext: true, spacing: { before: 0, after: 80 }, children: [new ExternalHyperlink({ link: s.quiz.url, children: [new TextRun({ text: t.quiz, bold: true, color: RUST, size: 17 })] })] })] : []),
      ...(place ? [...(s.quiz ? [belowPicture()] : []), ...mapAndText(s.picture, width => htmlToBlocks(e.body, nextList, width))] : htmlToBlocks(e.body, nextList, PAGE_W, undefined, Boolean(s.quiz))),
    ];
  };

  const page = { size: { width: mm(210), height: mm(297) }, margin: { top: mm(21), bottom: mm(16), left: mm(14), right: mm(14), header: mm(9), footer: mm(7) } };
  const header = new Header({ children: [new Paragraph({
    tabStops: [{ type: TabStopType.RIGHT, position: PAGE_W }], border: { bottom: line(ORANGE, 9, 4) }, spacing: { before: 0, after: 0, line: 240 },
    children: [new TextRun({ text: SITE_NAME[site], bold: true, color: NAVY, size: 20 }), new TextRun({ children: [new Tab(), `${t.title} | ${label}`], bold: true, color: GREY, size: 17 })],
  })] });
  const footer = new Footer({ children: [new Paragraph({
    tabStops: [{ type: TabStopType.RIGHT, position: PAGE_W }], spacing: { before: 0, after: 0, line: 240 },
    children: [new TextRun({ text: SITE_HOST[site], color: GREY, size: 16 }), new TextRun({ children: [new Tab(), PageNumber.CURRENT], bold: true, color: NAVY, size: 18 })],
  })] });

  // Two columns need a section of their own. A chapter with only shorts starts a page, or its heading could be left
  // alone at the foot of one: Word does not keep a heading with text in the next section. Later sections keep the header and footer of the contents.
  const sections: ISectionOptions[] = [
    { properties: { page: { ...page, margin: { top: mm(13), bottom: mm(5), left: mm(14), right: mm(14), header: 0, footer: 0 } } }, children: coverPage(site, lang, c.type, label, chapters, art) },
    {
      properties: { page, type: SectionType.NEXT_PAGE }, headers: { default: header }, footers: { default: footer },
      children: [new Paragraph({ spacing: { before: 0, after: 100 }, children: [new TextRun({ text: t.contents, bold: true, color: NAVY, size: 38 })] })],
    },
    { properties: { page, type: SectionType.CONTINUOUS, column: { count: 2, space: GAP } }, children: contents },
    { properties: { page, type: SectionType.CONTINUOUS }, children: [gap(14), guide, ...tracker, gap(1)] },
  ];
  if (facts) sections.push(
    { properties: { page, type: SectionType.NEXT_PAGE }, children: [heading(HeadingLevel.HEADING_1, facts.id, '', facts.name), new Paragraph({ spacing: { before: 0, after: 100 }, children: [new TextRun({ text: facts.note, color: GREY })] }), ...facts.list.map((x, i) => new Paragraph({
      keepLines: true, spacing: { before: 0, after: 110 }, tabStops: [{ type: TabStopType.LEFT, position: mm(7) }], indent: { left: mm(7), hanging: mm(7) },
      children: [new TextRun({ text: `${i + 1}.`, bold: true, color: RUST }), new TextRun({ children: [new Tab()] }),
        ...x.split(/\*\*(.+?)\*\*/).flatMap((part, n) => (part ? [new TextRun({ text: text(part), bold: n % 2 === 1 })] : []))],
    }))] },
  );
  chapters.forEach((ch, i) => {
    const body: Block[] = [heading(HeadingLevel.HEADING_1, ch.id, ch.no, ch.name), ...ch.full.flatMap(e => article(ch, e))];
    if (ch.shortsNo && ch.shorts.length) body.push(heading(HeadingLevel.HEADING_2, `s-${ch.no}`, ch.shortsNo, t.shorts));
    sections.push({ properties: { page, type: i && c.type === 'WEEKLY' && ch.full.length ? SectionType.CONTINUOUS : SectionType.NEXT_PAGE }, children: body });
    if (ch.shorts.length) sections.push({
      properties: { page, type: SectionType.CONTINUOUS, column: { count: 2, space: GAP } },
      children: ch.shorts.flatMap(e => {
        const quiz = ch.key !== DIGEST && e.story?.quiz;
        return [heading(HeadingLevel.HEADING_3, e.id, e.no, e.title, quiz ? quizCode(quiz, 16) : undefined), ...htmlToBlocks(e.body, nextList, COLUMN_W, 18, Boolean(quiz)),
          ...(ch.key !== DIGEST && e.story?.source ? [new Paragraph({ spacing: { before: 0, after: 60 }, children: sourceName(e.story, false) })] : [])];
      }),
    });
  });
  // The maps close the magazine
  maps?.maps.forEach((m, i) => {
    const size = jpegSize(m.image)!, scale = Math.min(px(182) / size.width, px(145) / size.height);
    const kinds = [...new Map(m.places.map(p => [p.kind, p.kindName] as const))];
    sections.push({ properties: { page, type: SectionType.NEXT_PAGE }, children: [
      ...(i ? [] : [heading(HeadingLevel.HEADING_1, maps.id, '', maps.name)]),
      new Paragraph({ keepNext: true, spacing: { before: 0, after: 100 }, children: [new TextRun({ text: m.name, bold: true, color: NAVY, size: 26 })] }),
      new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 0, after: 80, line: 240 }, children: [new ImageRun({ type: 'jpg', data: m.image, transformation: { width: Math.round(size.width * scale), height: Math.round(size.height * scale) } })] }),
      new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 0, after: 120 }, children: kinds.flatMap(([k, name], n) => [new TextRun({ text: `${n ? '     ' : ''}● `, color: KIND_COLOR[k].slice(1), size: 20 }), new TextRun({ text: name, size: 17 })]) }),
    ] }, { properties: { page, type: SectionType.CONTINUOUS, column: { count: 2, space: GAP } }, children: m.places.map((p, n) => new Paragraph({
      keepLines: true, spacing: { before: 0, after: 90 }, tabStops: [{ type: TabStopType.LEFT, position: mm(7) }], indent: { left: mm(7), hanging: mm(7) },
      children: [...(n === Math.ceil(m.places.length / 2) ? [new ColumnBreak()] : []), new TextRun({ text: `${n + 1}.`, bold: true, color: KIND_COLOR[p.kind].slice(1) }), new TextRun({ children: [new Tab()] }), new TextRun({ text: `${text(p.name)}: `, bold: true }), new TextRun(text(p.note))],
    })) });
  });

  const level = (format: any, sign: (l: number) => string) => [0, 1, 2, 3].map(l => ({
    level: l, format, text: sign(l), alignment: AlignmentType.LEFT, style: { run: { color: RUST }, paragraph: { indent: { left: 284 * (l + 1), hanging: 220 } } },
  }));
  const title = (size: number, before: number, after: number, color = NAVY) => ({ run: { font, size, bold: true, color }, paragraph: { spacing: { before, after, line: 264 }, keepNext: true, keepLines: true } });
  const doc = new Document({
    ...(files ? { fonts: [{ name: 'Poppins', data: files.regular, bold: files.bold }] } : {}),
    creator: SITE_NAME[site], title: `${t.kinds[c.type] || ''} ${t.title}: ${label}`.trim(),
    styles: {
      default: {
        document: { run: { font, size: 18, color: '1A1F2E', language: { value: 'en-IN', bidirectional: 'hi-IN' } }, paragraph: { spacing: { line: 264 } } },
        title: { run: { font, size: lang === 'hi' ? 116 : 122, bold: true, color: NAVY }, paragraph: { spacing: { before: 0, after: mm(2), line: lang === 'hi' ? 230 : 180 } } },
        heading1: title(32, 280, 240, 'FFFFFF'), heading2: title(25, 300, 150), heading3: title(20, 200, 90), heading4: title(21, 110, 40),
        hyperlink: { run: { color: '1A1F2E', underline: { type: 'none' } } },
      },
      // The page number is a field, which takes its look from the line's style
      paragraphStyles: ([['ch', 20, true, NAVY], ['ar', 17, true, '1A1F2E'], ['sh', 16, false, '3B4157']] as const).map(([kind, size, bold, color]) => (
        { id: `contents-${kind}`, name: `Contents ${kind}`, basedOn: 'Normal', run: { font, size, bold, color } })),
    },
    numbering: { config: [
      { reference: 'bullets', levels: level(LevelFormat.BULLET, () => '•') },
      { reference: 'numbers', levels: level(LevelFormat.DECIMAL, l => `%${l + 1}.`) },
    ] },
    sections,
  });
  return Packer.toBuffer(doc);
}

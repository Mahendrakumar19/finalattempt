/** The Word file of a compilation: what an admin downloads to check or edit before approving. */
import * as cheerio from 'cheerio';
import {
  AlignmentType, BorderStyle, Document, ExternalHyperlink, Footer, Header, HeadingLevel, LevelFormat, Packer, PageNumber,
  Paragraph, ParagraphChild, Table, TableCell, TableRow, TextRun, WidthType,
} from 'docx';
import type { CompilationSite } from '../db';
import { BOOK_TEXT, PdfLang, SITE_NAME, Story, formatDate, groupStories, periodLabel } from './compilationPdfRender';

type Style = { bold?: boolean; italics?: boolean; superScript?: boolean; subScript?: boolean };
type Block = Paragraph | Table;

const BLOCKS = new Set(['p', 'div', 'section', 'article', 'header', 'footer', 'aside', 'main', 'figure', 'figcaption', 'blockquote', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'table', 'hr', 'pre', 'dl', 'dt', 'dd']);
// Control characters are not allowed in a Word file and would stop it from opening
const text = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '').replace(/\s+/g, ' ');

/** Article HTML as Word paragraphs, lists and tables. */
export function htmlToBlocks(html: string, nextList: () => number): Block[] {
  const $ = cheerio.load(`<body>${html}</body>`);
  const out: Block[] = [];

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
  const walk = (nodes: any[], style: Style, para: any, list: { level: number; ref: string; instance: number } | null, target: Block[]) => {
    let loose: any[] = [];
    let first = true;
    const flush = () => {
      const children = inline(loose, style);
      const hasText = loose.some(n => $(n).text().trim());
      loose = [];
      if (!hasText) return;
      // Only the first paragraph of a list item carries the bullet or number
      const listProps = list ? (first ? { numbering: { reference: list.ref, level: list.level, instance: list.instance } } : { indent: { left: 360 * (list.level + 2) } }) : {};
      first = false;
      target.push(new Paragraph({ spacing: { after: 100 }, ...para, ...listProps, children }));
    };
    for (const n of nodes) {
      const isBlock = n.type === 'tag' && (BLOCKS.has(n.name) || $(n).find([...BLOCKS].join(',')).length > 0);
      if (!isBlock) { if (n.type === 'text' || n.type === 'tag') loose.push(n); continue; }
      flush();
      const kids = n.children || [];
      if (/^h[1-6]$/.test(n.name)) walk(kids, style, { heading: HeadingLevel.HEADING_4, spacing: { before: 160, after: 60 } }, null, target);
      else if (n.name === 'ul' || n.name === 'ol') {
        const next = { level: Math.min(list ? list.level + 1 : 0, 3), ref: n.name === 'ol' ? 'numbers' : 'bullets', instance: n.name === 'ol' || !list ? nextList() : list.instance };
        for (const li of kids) if (li.type === 'tag') walk(li.name === 'li' ? li.children : [li], style, { spacing: { after: 60 } }, next, target);
      } else if (n.name === 'table') {
        const table = toTable(n, style);
        if (table) target.push(table, new Paragraph({ spacing: { after: 80 }, children: [] }));
      } else if (n.name === 'blockquote') walk(kids, { ...style, italics: true }, { ...para, indent: { left: 360 } }, null, target);
      else if (n.name !== 'hr') walk(kids, style, para, list && first ? list : null, target);
      if (list) first = first && !$(n).text().trim();
    }
    flush();
  };

  const toTable = (n: any, style: Style): Table | null => {
    const rows = $(n).find('tr').toArray().filter(tr => $(tr).closest('table').is(n));
    const span = (cell: any) => Math.max(1, Math.min(20, parseInt($(cell).attr('colspan') || '1', 10) || 1));
    const cellsOf = (tr: any) => $(tr).children('td,th').toArray();
    const cols = Math.max(0, ...rows.map(tr => cellsOf(tr).reduce((sum, c) => sum + span(c), 0)));
    if (!cols) return null;
    const border = { style: BorderStyle.SINGLE, size: 4, color: 'C9C4B8' };
    return new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: { top: border, bottom: border, left: border, right: border, insideHorizontal: border, insideVertical: border },
      rows: rows.filter(tr => cellsOf(tr).length).map(tr => new TableRow({
        cantSplit: true,
        children: cellsOf(tr).map((cell: any) => {
          const blocks: Block[] = [];
          walk(cell.children as any[], cell.name === 'th' ? { ...style, bold: true } : style, { spacing: { after: 40 } }, null, blocks);
          // Word needs every cell to end with a paragraph
          if (!(blocks[blocks.length - 1] instanceof Paragraph)) blocks.push(new Paragraph({ children: [] }));
          return new TableCell({ columnSpan: span(cell), margins: { top: 40, bottom: 40, left: 80, right: 80 }, shading: cell.name === 'th' ? { fill: 'F1EDE3' } : undefined, children: blocks });
        }),
      })),
    });
  };

  walk($('body').contents().toArray() as any[], {}, {}, null, out);
  return out;
}

export async function compilationDocx(site: CompilationSite, lang: PdfLang, c: { type: string; periodKey: string; fromDate: string; toDate: string }, stories: Story[]): Promise<Buffer> {
  const t = BOOK_TEXT[lang];
  const font = lang === 'hi' ? 'Nirmala UI' : 'Calibri';
  const label = periodLabel(lang, c);
  let lists = 0;
  const nextList = () => ++lists;

  const children: Block[] = [
    new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun(`${t.types[c.type] || c.type} ${t.title}`)] }),
    new Paragraph({ spacing: { after: 300 }, children: [new TextRun({ text: `${label} · ${t.stories(stories.length)}`, color: '5A6072', size: 24 })] }),
  ];
  groupStories(stories).forEach((group, gi) => {
    children.push(new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: gi > 0, children: [new TextRun(t.sections[group.section])] }));
    for (const s of group.list) {
      children.push(new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun(text(s.title))] }));
      const meta = [formatDate(lang, s.date), s.state && (t.states[s.state] || s.state), s.gs, s.englishOnly && t.englishOnly].filter(Boolean).join(' · ');
      children.push(new Paragraph({ spacing: { after: 80 }, children: [new TextRun({ text: meta, color: '5A6072', size: 18 })] }));
      if (s.summary) children.push(new Paragraph({ spacing: { after: 120 }, children: [new TextRun({ text: text(s.summary), italics: true })] }));
      children.push(...htmlToBlocks(s.body, nextList));
    }
  });

  const level = (format: any, mark: (l: number) => string) => [0, 1, 2, 3].map(l => ({
    level: l, format, text: mark(l), alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 360 * (l + 1), hanging: 260 } } },
  }));
  const heading = (size: number, before: number) => ({ run: { font, size, bold: true, color: '0C1E3B' }, paragraph: { spacing: { before, after: 80 }, keepNext: true } });
  const doc = new Document({
    creator: SITE_NAME[site], title: `${t.types[c.type] || c.type} ${t.title}: ${label}`,
    styles: {
      default: {
        document: { run: { font, size: 21 }, paragraph: { spacing: { line: 276 } } },
        title: heading(48, 0), heading1: heading(34, 240), heading2: heading(27, 260), heading4: heading(22, 160),
      },
    },
    numbering: { config: [
      { reference: 'bullets', levels: level(LevelFormat.BULLET, () => '•') },
      { reference: 'numbers', levels: level(LevelFormat.DECIMAL, l => `%${l + 1}.`) },
    ] },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1100, bottom: 1100, left: 1000, right: 1000 } } },
      headers: { default: new Header({ children: [new Paragraph({ children: [new TextRun({ text: `${SITE_NAME[site]} · ${label}`, color: '5A6072', size: 17 })] })] }) },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT, ' / ', PageNumber.TOTAL_PAGES], color: '5A6072', size: 17 })] })] }) },
      children,
    }],
  });
  return Packer.toBuffer(doc);
}

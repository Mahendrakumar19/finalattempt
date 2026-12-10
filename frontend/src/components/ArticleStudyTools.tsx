'use client';

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import {
  Bookmark, BookmarkCheck, CircleCheck, Circle, Highlighter, NotebookPen, Eraser,
  Bold, Italic, Underline, Heading, List, ListOrdered, AlignLeft, AlignCenter, AlignRight,
  Trash2, X,
} from 'lucide-react';

/**
 * Reader tools for a current-affairs article: mark as read, bookmark,
 * colour highlights on the article text and rich-text personal notes.
 * Everything is stored in this browser's localStorage.
 */

interface HighlightRange { id: string; s: number; e: number; c: string; t: string }
interface NoteItem { id: string; html: string; at: number }
export interface BookmarkItem { slug: string; title: string; url: string; date?: string; savedAt: number }

const READ_KEY = 'fa_ca_read';
const BOOKMARK_KEY = 'fa_ca_bookmarks';
const hlKey = (slug: string, lang: string) => `fa_ca_hl:${slug}:${lang}`;
const notesKey = (slug: string) => `fa_ca_notes:${slug}`;

const COLOURS = ['#FFE58A', '#B6F0C8', '#FFC6DC', '#C4E1FF'];
const ERASER = -1;

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: tools keep working for this visit */
  }
}

const NOTE_TOOLS: { label: string; Icon: typeof Bold; cmd: string; value?: string }[] = [
  { label: 'Bold', Icon: Bold, cmd: 'bold' },
  { label: 'Italic', Icon: Italic, cmd: 'italic' },
  { label: 'Underline', Icon: Underline, cmd: 'underline' },
  { label: 'Heading', Icon: Heading, cmd: 'formatBlock', value: '<h3>' },
  { label: 'Bullets', Icon: List, cmd: 'insertUnorderedList' },
  { label: 'Numbering', Icon: ListOrdered, cmd: 'insertOrderedList' },
  { label: 'Align left', Icon: AlignLeft, cmd: 'justifyLeft' },
  { label: 'Align centre', Icon: AlignCenter, cmd: 'justifyCenter' },
  { label: 'Align right', Icon: AlignRight, cmd: 'justifyRight' },
];

const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

// ── Notes HTML sanitiser: keeps only basic formatting produced by the toolbar ──
const ALLOWED_TAGS = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'H3', 'H4', 'P', 'DIV', 'BR', 'UL', 'OL', 'LI', 'SPAN']);

function sanitizeNoteHtml(html: string): string {
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  const clean = (node: Node): Node | null => {
    if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.textContent || '');
    if (node.nodeType !== Node.ELEMENT_NODE) return null;
    const el = node as HTMLElement;
    const kids = Array.from(el.childNodes).map(clean).filter((n): n is Node => !!n);
    if (!ALLOWED_TAGS.has(el.tagName)) {
      const frag = document.createDocumentFragment();
      kids.forEach(k => frag.appendChild(k));
      return frag;
    }
    const out = document.createElement(el.tagName.toLowerCase());
    const align = el.style?.textAlign || el.getAttribute('align') || '';
    if (['left', 'center', 'right'].includes(align)) out.style.textAlign = align;
    kids.forEach(k => out.appendChild(k));
    return out;
  };
  const root = doc.body.firstChild;
  const wrap = document.createElement('div');
  if (root) Array.from(root.childNodes).forEach(n => { const c = clean(n); if (c) wrap.appendChild(c); });
  return wrap.innerHTML;
}

// ── Highlight DOM helpers ──
function unwrapHighlights(root: HTMLElement) {
  root.querySelectorAll('mark[data-fa-hl]').forEach(mark => {
    const parent = mark.parentNode;
    if (!parent) return;
    while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
    parent.removeChild(mark);
  });
  root.normalize();
}

function wrapRange(root: HTMLElement, hl: HighlightRange) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const targets: { node: Text; from: number; to: number }[] = [];
  let pos = 0;
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    const len = n.data.length;
    const from = Math.max(hl.s, pos);
    const to = Math.min(hl.e, pos + len);
    if (from < to) targets.push({ node: n, from: from - pos, to: to - pos });
    pos += len;
    if (pos >= hl.e) break;
  }
  targets.forEach(({ node, from, to }) => {
    if (!node.data.slice(from, to).trim()) return;
    const middle = node.splitText(from);
    middle.splitText(to - from);
    const mark = document.createElement('mark');
    mark.dataset.faHl = hl.id;
    mark.style.background = hl.c;
    mark.style.color = '#111';
    mark.style.borderRadius = '3px';
    mark.style.padding = '0 1px';
    middle.parentNode?.insertBefore(mark, middle);
    mark.appendChild(middle);
  });
}

function textOffset(root: HTMLElement, container: Node, offset: number) {
  const pre = document.createRange();
  pre.selectNodeContents(root);
  pre.setEnd(container, offset);
  return pre.toString().length;
}

interface ArticleStudyToolsProps {
  slug: string;
  title: string;
  url: string;
  date?: string;
  lang: 'en' | 'hi';
  contentRef: RefObject<HTMLDivElement | null>;
  /** Changes whenever the article HTML is re-rendered, so highlights are re-applied. */
  contentVersion: string;
}

export default function ArticleStudyTools({ slug, title, url, date, lang, contentRef, contentVersion }: ArticleStudyToolsProps) {
  const hi = lang === 'hi';
  const L = hi
    ? {
        mark: 'पढ़ा हुआ चिह्नित करें', marked: 'पढ़ लिया', bm: 'बुकमार्क', bmd: 'बुकमार्क हुआ', hl: 'हाइलाइट', notes: 'नोट्स',
        hlOn: 'माउस या उँगली से कोई भी शब्द चुनें — वह आपके चुने रंग में हाइलाइट हो जाएगा।',
        eraser: 'मिटाएँ', clear: 'सब हटाएँ', done: 'बंद करें', hlList: 'इस लेख में आपके हाइलाइट', noHl: 'अभी कोई हाइलाइट नहीं।',
        notesT: 'इस लेख पर मेरे नोट्स', notePh: 'अपना नोट लिखें… बुलेट, नंबरिंग और अलाइनमेंट के लिए टूलबार का उपयोग करें',
        save: 'नोट सेव करें', del: 'हटाएँ', noNotes: 'अभी कोई नोट नहीं।', saved: 'सेव हो गया ✓',
      }
    : {
        mark: 'Mark as read', marked: 'Read', bm: 'Bookmark', bmd: 'Bookmarked', hl: 'Highlight', notes: 'Notes',
        hlOn: 'Select any words with your mouse or finger — they get highlighted in the colour you pick.',
        eraser: 'Eraser', clear: 'Clear all', done: 'Done', hlList: 'Your highlights in this article', noHl: 'No highlights yet.',
        notesT: 'My notes on this article', notePh: 'Write your note… use the toolbar for bullets, numbering and alignment',
        save: 'Save note', del: 'Delete', noNotes: 'No notes yet.', saved: 'Saved ✓',
      };

  // Parent remounts this component (key) per article + language, so lazy initial reads are enough
  const [isRead, setIsRead] = useState(() => readJson<string[]>(READ_KEY, []).includes(slug));
  const [isBookmarked, setIsBookmarked] = useState(() => readJson<BookmarkItem[]>(BOOKMARK_KEY, []).some(b => b.slug === slug));
  const [highlights, setHighlights] = useState<HighlightRange[]>(() => readJson<HighlightRange[]>(hlKey(slug, lang), []));
  const [notes, setNotes] = useState<NoteItem[]>(() => readJson<NoteItem[]>(notesKey(slug), []));
  const [panel, setPanel] = useState<'hl' | 'notes' | null>(null);
  const [colour, setColour] = useState(0);
  const [justSaved, setJustSaved] = useState(false);
  const editorRef = useRef<HTMLDivElement>(null);

  const saveHighlights = useCallback((next: HighlightRange[]) => {
    setHighlights(next);
    if (next.length) writeJson(hlKey(slug, lang), next);
    else window.localStorage.removeItem(hlKey(slug, lang));
  }, [slug, lang]);

  // Paint highlights onto the article HTML
  useEffect(() => {
    const root = contentRef.current;
    if (!root) return;
    unwrapHighlights(root);
    [...highlights].sort((a, b) => a.s - b.s).forEach(h => wrapRange(root, h));
  }, [highlights, contentVersion, contentRef]);

  // Capture selections while the highlighter is on
  useEffect(() => {
    const root = contentRef.current;
    if (!root || panel !== 'hl') return;

    const onSelect = () => {
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount) return;
      const range = sel.getRangeAt(0);
      if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return;

      let s: number;
      let e: number;
      if (sel.isCollapsed) {
        // Eraser click on a highlight removes that whole highlight
        if (colour !== ERASER) return;
        const mark = (range.startContainer.parentElement)?.closest('mark[data-fa-hl]') as HTMLElement | null;
        if (!mark) return;
        saveHighlights(highlights.filter(h => h.id !== mark.dataset.faHl));
        return;
      } else {
        s = textOffset(root, range.startContainer, range.startOffset);
        e = textOffset(root, range.endContainer, range.endOffset);
      }
      if (e <= s) return;
      const text = range.toString().trim();
      try { sel.removeAllRanges(); } catch { /* ignore */ }

      // Cut existing highlights that overlap the new selection
      const fullText = root.textContent || '';
      const next: HighlightRange[] = [];
      highlights.forEach(h => {
        if (h.e <= s || h.s >= e) { next.push(h); return; }
        if (h.s < s) next.push({ ...h, id: uid(), e: s, t: fullText.slice(h.s, s).trim() });
        if (h.e > e) next.push({ ...h, id: uid(), s: e, t: fullText.slice(e, h.e).trim() });
      });
      if (colour !== ERASER && text) next.push({ id: uid(), s, e, c: COLOURS[colour], t: text });
      saveHighlights(next.filter(h => h.t));
    };

    const onTouchEnd = () => window.setTimeout(onSelect, 30);
    root.addEventListener('mouseup', onSelect);
    root.addEventListener('touchend', onTouchEnd);
    root.classList.add('fa-hl-active');
    return () => {
      root.removeEventListener('mouseup', onSelect);
      root.removeEventListener('touchend', onTouchEnd);
      root.classList.remove('fa-hl-active');
    };
  }, [panel, colour, highlights, saveHighlights, contentRef]);

  const toggleRead = () => {
    const list = readJson<string[]>(READ_KEY, []).filter(s => s !== slug);
    if (!isRead) list.push(slug);
    writeJson(READ_KEY, list);
    setIsRead(!isRead);
    window.dispatchEvent(new CustomEvent('fa-ca-read-changed'));
  };

  const toggleBookmark = () => {
    const list = readJson<BookmarkItem[]>(BOOKMARK_KEY, []).filter(b => b.slug !== slug);
    if (!isBookmarked) list.unshift({ slug, title, url, date, savedAt: Date.now() });
    writeJson(BOOKMARK_KEY, list);
    setIsBookmarked(!isBookmarked);
  };

  const exec = (cmd: string, value?: string) => {
    editorRef.current?.focus();
    // execCommand is deprecated but remains the simplest dependable rich-text primitive for contentEditable
    document.execCommand(cmd, false, value);
  };

  const saveNote = () => {
    const ed = editorRef.current;
    if (!ed) return;
    const html = sanitizeNoteHtml(ed.innerHTML);
    const plain = ed.textContent?.trim();
    if (!plain) return;
    const next = [{ id: uid(), html, at: Date.now() }, ...notes];
    setNotes(next);
    writeJson(notesKey(slug), next);
    ed.innerHTML = '';
    setJustSaved(true);
    window.setTimeout(() => setJustSaved(false), 1500);
  };

  const deleteNote = (id: string) => {
    const next = notes.filter(n => n.id !== id);
    setNotes(next);
    if (next.length) writeJson(notesKey(slug), next);
    else window.localStorage.removeItem(notesKey(slug));
  };

  const btn = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer';
  const idle = 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:border-[#1E3A8A]/40 dark:hover:border-amber-400/40';


  return (
    <div className="no-print space-y-3">
      {/* Tool buttons */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={toggleRead}
          aria-pressed={isRead}
          className={`${btn} ${isRead ? 'border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' : idle}`}
        >
          {isRead ? <CircleCheck className="w-3.5 h-3.5" /> : <Circle className="w-3.5 h-3.5" />}
          {isRead ? L.marked : L.mark}
        </button>
        <button
          type="button"
          onClick={toggleBookmark}
          aria-pressed={isBookmarked}
          className={`${btn} ${isBookmarked ? 'border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400' : idle}`}
        >
          {isBookmarked ? <BookmarkCheck className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
          {isBookmarked ? L.bmd : L.bm}
        </button>
        <button
          type="button"
          onClick={() => setPanel(panel === 'hl' ? null : 'hl')}
          aria-pressed={panel === 'hl'}
          className={`${btn} ${panel === 'hl' ? 'border-[#E5C200] bg-[#FFE58A] text-[#111]' : idle}`}
        >
          <Highlighter className="w-3.5 h-3.5" />
          {L.hl}{highlights.length ? ` (${highlights.length})` : ''}
        </button>
        <button
          type="button"
          onClick={() => setPanel(panel === 'notes' ? null : 'notes')}
          aria-pressed={panel === 'notes'}
          className={`${btn} ${panel === 'notes' ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white' : idle}`}
        >
          <NotebookPen className="w-3.5 h-3.5" />
          {L.notes}{notes.length ? ` (${notes.length})` : ''}
        </button>
      </div>

      {/* Highlighter panel */}
      {panel === 'hl' && (
        <div className="rounded-2xl border border-[#F2D675] bg-[#FFF8D6] dark:bg-amber-500/10 dark:border-amber-500/30 p-3.5 space-y-3 text-sm text-slate-800 dark:text-slate-200">
          <p className="text-xs font-semibold">{L.hlOn}</p>
          <div className="flex flex-wrap items-center gap-2">
            {COLOURS.map((c, i) => (
              <button
                key={c}
                type="button"
                aria-label={`Colour ${i + 1}`}
                aria-pressed={colour === i}
                onClick={() => setColour(i)}
                className={`w-8 h-8 rounded-full cursor-pointer transition-transform ${colour === i ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white dark:ring-offset-slate-900 scale-105' : 'border border-slate-300'}`}
                style={{ background: c }}
              />
            ))}
            <button
              type="button"
              aria-pressed={colour === ERASER}
              onClick={() => setColour(ERASER)}
              className={`${btn} ${colour === ERASER ? 'border-slate-900 bg-slate-900 text-white dark:bg-white dark:text-slate-900' : idle}`}
            >
              <Eraser className="w-3.5 h-3.5" /> {L.eraser}
            </button>
            <button type="button" onClick={() => saveHighlights([])} disabled={!highlights.length} className={`${btn} ${idle} disabled:opacity-40 disabled:cursor-not-allowed`}>
              <Trash2 className="w-3.5 h-3.5" /> {L.clear}
            </button>
            <span className="flex-1" />
            <button type="button" onClick={() => setPanel(null)} className={`${btn} border-slate-900 bg-slate-900 text-white dark:bg-white dark:text-slate-900 dark:border-white`}>
              {L.done}
            </button>
          </div>
          <div className="border-t border-[#F2D675]/70 dark:border-amber-500/20 pt-2.5">
            <p className="text-xs font-black mb-1.5">{L.hlList}</p>
            {highlights.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">{L.noHl}</p>
            ) : (
              <ul className="space-y-1.5 max-h-48 overflow-y-auto">
                {highlights.map(h => (
                  <li key={h.id} className="flex items-start gap-2 text-[13px] leading-snug">
                    <span className="mt-1 w-2.5 h-2.5 rounded-full shrink-0" style={{ background: h.c }} />
                    <span className="flex-1 line-clamp-2">{h.t}</span>
                    <button
                      type="button"
                      aria-label={L.del}
                      onClick={() => saveHighlights(highlights.filter(x => x.id !== h.id))}
                      className="text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* Notes panel */}
      {panel === 'notes' && (
        <div className="rounded-2xl border border-[#F0D9B0] bg-[#FFF6E8] dark:bg-slate-800/60 dark:border-white/10 p-3.5 space-y-2.5 text-slate-800 dark:text-slate-200">
          <div className="flex items-center justify-between">
            <p className="text-sm font-black">{L.notesT}</p>
            <button type="button" onClick={() => setPanel(null)} aria-label={L.done} className="text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div>
            <div role="toolbar" aria-label={L.notesT} className="flex flex-wrap gap-1 rounded-t-xl border border-b-0 border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 p-1.5">
              {NOTE_TOOLS.map(({ label, Icon, cmd, value }) => (
                <button
                  key={label}
                  type="button"
                  title={label}
                  aria-label={label}
                  onMouseDown={e => { e.preventDefault(); exec(cmd, value); }}
                  className="w-8 h-8 rounded-lg border border-slate-100 dark:border-white/5 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-amber-100 dark:hover:bg-amber-500/20 flex items-center justify-center cursor-pointer"
                >
                  <Icon className="w-3.5 h-3.5" />
                </button>
              ))}
            </div>
            <div
              ref={editorRef}
              contentEditable
              suppressContentEditableWarning
              role="textbox"
              aria-multiline="true"
              aria-label={L.notesT}
              data-ph={L.notePh}
              className="fa-note-editor min-h-[110px] rounded-b-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 p-3 text-[15px] leading-relaxed outline-none focus:border-amber-500"
            />
          </div>
          <div className="flex items-center gap-3">
            <button type="button" onClick={saveNote} className={`${btn} border-slate-900 bg-slate-900 text-white dark:bg-amber-500 dark:border-amber-500 dark:text-slate-950`}>
              {L.save}
            </button>
            {justSaved && <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">{L.saved}</span>}
          </div>
          {notes.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">{L.noNotes}</p>
          ) : (
            <div className="space-y-2">
              {notes.map(n => (
                <div key={n.id} className="flex items-start justify-between gap-3 rounded-xl border border-slate-100 dark:border-white/10 bg-white dark:bg-slate-900 px-3 py-2.5">
                  <div className="fa-note-view flex-1 min-w-0 text-sm leading-relaxed" dangerouslySetInnerHTML={{ __html: n.html }} />
                  <button type="button" onClick={() => deleteNote(n.id)} className="text-xs font-bold text-[#8B1A2B] dark:text-rose-400 hover:underline cursor-pointer shrink-0">
                    {L.del}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

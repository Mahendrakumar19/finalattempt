'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import { Noto_Sans } from 'next/font/google';
import { useRouter, useSearchParams } from 'next/navigation';
import { useLocale } from '@/context/LocaleContext';
import {
  Calendar as CalendarIcon, ArrowLeft, Clock,
  ChevronRight, ChevronLeft, FileText,
  ListOrdered, ChevronDown, ChevronUp, Tag, X, Menu,
  Share2, Download, Check, Radio
} from 'lucide-react';
import { db, DynamicCurrentAffairEdition, DynamicCurrentAffairArticle } from '@/services/db';
import PdfLetterhead, { triggerPdfDownload } from '@/components/PdfLetterhead';
import ArticleStudyTools from '@/components/ArticleStudyTools';
import TopicQuizLink from '@/components/TopicQuizLink';
import { toHouseHtml } from '@/utils/houseHtml';
import { sanitizeArticleHtml } from '@/utils/sanitizeArticleHtml';
import { stripMediaCredits } from '@/utils/stripMediaCredits';

// Article text only; Hindi falls through to the site-wide Noto Sans Devanagari
const notoSans = Noto_Sans({
  subsets: ['latin'],
  variable: '--font-noto',
  display: 'swap',
});

interface NewsTodayLayoutProps {
  currentDateStr?: string;
  currentArticleSlug?: string;
  categorySlug?: string;
}

interface TocItem {
  id: string;
  text: string;
  level: number;
}

// ?topic= values used by the Current Affairs menus (State Specials, subjects, editorials)
const TOPIC_LABELS: Record<string, { en: string; hi: string }> = {
  bihar: { en: 'Bihar Special', hi: 'बिहार विशेष' },
  up: { en: 'UP Special', hi: 'उत्तर प्रदेश विशेष' },
  arunachal: { en: 'Arunachal Special', hi: 'अरुणाचल विशेष' },
  national: { en: 'National', hi: 'राष्ट्रीय' },
  international: { en: 'International', hi: 'अंतर्राष्ट्रीय' },
  editorials: { en: 'Editorials', hi: 'संपादकीय' },
};

function articleMatchesTopic(category: string | undefined, topic: string): boolean {
  if (!topic) return true;
  const c = (category || '').toLowerCase();
  if (topic === 'editorials') return c === 'editorial' || c === 'editorials' || c === 'mains';
  return c === topic;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

export default function NewsTodayLayout({
  currentDateStr: routeDateStr,
  currentArticleSlug,
}: NewsTodayLayoutProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { locale } = useLocale();
  // Older links and the sitemap use /current-affairs/daily?date=YYYY-MM-DD
  const queryDate = searchParams?.get('date') || '';
  const currentDateStr = routeDateStr || (/^\d{4}-\d{2}-\d{2}$/.test(queryDate) ? queryDate : undefined);
  const rawTopic = (searchParams?.get('topic') || '').toLowerCase();
  const topicParam = TOPIC_LABELS[rawTopic] ? rawTopic : '';

  const [editions, setEditions] = useState<DynamicCurrentAffairEdition[]>([]);
  const [currentEdition, setCurrentEdition] = useState<DynamicCurrentAffairEdition | null>(null);
  const [activeArticle, setActiveArticle] = useState<DynamicCurrentAffairArticle | null>(null);
  const [loading, setLoading] = useState(true);

  // UI state toggles
  const [tocExpanded, setTocExpanded] = useState(true);
  const [calendarExpanded, setCalendarExpanded] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleShare = async () => {
    if (typeof window !== 'undefined') {
      const shareUrl = window.location.href;
      const shareTitle = activeArticle?.title || 'Current Affairs - Final Attempt';
      if (navigator.share) {
        try {
          await navigator.share({
            title: shareTitle,
            text: shareTitle,
            url: shareUrl,
          });
          return;
        } catch {
          // ignore or fall back
        }
      }
      try {
        await navigator.clipboard.writeText(shareUrl);
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      } catch {
        // clipboard fallback
      }
    }
  };

  // "Also in News" boxes can be folded; a folded <details> is left out of print, so the
  // PDF (window.print) and Ctrl+P open every box first.
  useEffect(() => {
    const openAll = () => {
      articleBodyRef.current?.querySelectorAll('details.fa-news-box').forEach((d) => { (d as HTMLDetailsElement).open = true; });
    };
    window.addEventListener('beforeprint', openAll);
    return () => window.removeEventListener('beforeprint', openAll);
  }, []);

  const handleDownloadPdf = () => {
    triggerPdfDownload(activeArticle?.title || 'Current Affairs');
  };

  // Calendar Date State & Prop Synchronization without cascading render
  const [prevDateStr, setPrevDateStr] = useState(currentDateStr);
  const [calendarDate, setCalendarDate] = useState<Date>(() => {
    if (currentDateStr) {
      const parts = currentDateStr.split('-');
      if (parts.length === 3) {
        return new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
      }
    }
    return new Date();
  });

  if (prevDateStr !== currentDateStr) {
    setPrevDateStr(currentDateStr);
    if (currentDateStr) {
      const parts = currentDateStr.split('-');
      if (parts.length === 3) {
        setCalendarDate(new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10)));
      }
    }
  }

  // In-memory article cache to enable instant 0ms topic switching
  const articleCacheRef = useRef<Map<string, DynamicCurrentAffairArticle>>(new Map());
  const articleBodyRef = useRef<HTMLDivElement>(null);

  // Fetch All Editions
  useEffect(() => {
    async function loadData() {
      setLoading(true);
      try {
        const initialDate = currentDateStr;
        let resolvedEdition: DynamicCurrentAffairEdition | null = null;

        // The editions list (calendar dots) loads alongside; a page for a date does not wait for it
        const listPromise = db.getDynamicCurrentAffairsEditions(false).catch(() => [] as DynamicCurrentAffairEdition[]);
        listPromise.then(l => { if (!cancelled) setEditions(l || []); });

        if (initialDate) {
          resolvedEdition = await db.getDynamicCurrentAffairsEditionByDate(initialDate, false).catch(() => null);
        }

        const list = !initialDate || !resolvedEdition ? await listPromise : [];

        if (!initialDate && !resolvedEdition && list && list.length > 0) {
          const sorted = [...list].filter(e => e && e.publishDate).sort((a, b) => b.publishDate.localeCompare(a.publishDate));
          // With ?topic= (e.g. State Specials), open the latest edition that actually has that topic
          const target = (topicParam && sorted.find(e => e.articles?.some(a => articleMatchesTopic(a.category, topicParam)))) || sorted[0];
          if (target) {
            resolvedEdition = await db.getDynamicCurrentAffairsEditionByDate(target.publishDate, false).catch(() => null);
            if (!resolvedEdition) {
              resolvedEdition = target;
            }
          }
        }

        if (resolvedEdition) {
          setCurrentEdition(resolvedEdition);
          if (resolvedEdition.articles && resolvedEdition.articles.length > 0) {
            const cleanCurrentSlug = currentArticleSlug ? currentArticleSlug.replace(/^[0-9]{4}-[0-9]{2}-[0-9]{2}-[a-z0-9]+-/, '') : '';
            let matched = currentArticleSlug
              ? resolvedEdition.articles.find(a => 
                  a.slug === currentArticleSlug || 
                  a.id === currentArticleSlug ||
                  (cleanCurrentSlug && a.slug === cleanCurrentSlug)
                )
              : (resolvedEdition.articles.find(a => articleMatchesTopic(a.category, topicParam)) || resolvedEdition.articles[0]);

            // Not in this day's edition: it may have been moved to another date
            if (!matched && currentArticleSlug) {
              const moved = await db.getDynamicCurrentAffairArticle(currentArticleSlug, false).catch(() => null);
              if (moved?.id) matched = moved;
            }

            // Never show a different article in its place: the page says it was not found instead
            setActiveArticle(matched || null);

            if (matched && matched.slug) {
              const fullArt = await db.getDynamicCurrentAffairArticle(matched.slug, false).catch(() => null);
              if (fullArt) {
                setActiveArticle(fullArt);
              }
            }
          } else {
            setActiveArticle(null);
          }
        } else {
          setCurrentEdition(null);
          setActiveArticle(null);
        }
      } catch (err) {
        console.error('Error loading News Today data:', err);
      } finally {
        setLoading(false);
      }
    }
    let cancelled = false;
    loadData();
    return () => { cancelled = true; };
  }, [currentDateStr, currentArticleSlug, locale, topicParam]);

  // Set of dates that have published editions (YYYY-MM-DD)
  const publishedDatesSet = useMemo(() => {
    return new Set(editions.map(e => e.publishDate));
  }, [editions]);

  // Unique Years available in DB + Current & Recent Years
  const availableYears = useMemo(() => {
    const yearsSet = new Set<string>();
    const nowYr = new Date().getFullYear();
    for (let y = nowYr - 3; y <= nowYr + 1; y++) {
      yearsSet.add(String(y));
    }
    editions.forEach(ed => {
      const yr = ed.publishDate.split('-')[0];
      if (yr) yearsSet.add(yr);
    });
    return Array.from(yearsSet).sort((a, b) => Number(b) - Number(a));
  }, [editions]);

  // Calendar Day Generation Helper
  const calendarDays = useMemo(() => {
    const year = calendarDate.getFullYear();
    const month = calendarDate.getMonth();

    const firstDayIndex = new Date(year, month, 1).getDay(); // 0 = Sun
    const totalDays = new Date(year, month + 1, 0).getDate();

    const days: Array<{ day: number | null; dateStr: string | null; hasEdition: boolean; isSelected: boolean }> = [];

    for (let i = 0; i < firstDayIndex; i++) {
      days.push({ day: null, dateStr: null, hasEdition: false, isSelected: false });
    }

    const selectedStr = currentDateStr || (currentEdition?.publishDate || '');

    for (let d = 1; d <= totalDays; d++) {
      const mStr = String(month + 1).padStart(2, '0');
      const dStr = String(d).padStart(2, '0');
      const formatted = `${year}-${mStr}-${dStr}`;

      days.push({
        day: d,
        dateStr: formatted,
        hasEdition: publishedDatesSet.has(formatted),
        isSelected: formatted === selectedStr
      });
    }

    return days;
  }, [calendarDate, publishedDatesSet, currentDateStr, currentEdition]);

  // Dropdown Change Handlers — Update calendar grid view without forcing invalid redirects
  const handleYearChange = (newYearStr: string) => {
    const yr = parseInt(newYearStr, 10);
    const mo = calendarDate.getMonth();
    setCalendarDate(new Date(yr, mo, 1));
  };

  const handleMonthChange = (newMonthIdxStr: string) => {
    const yr = calendarDate.getFullYear();
    const mo = parseInt(newMonthIdxStr, 10);
    setCalendarDate(new Date(yr, mo, 1));
  };

  const handleDayChange = (newDayStr: string) => {
    const yr = calendarDate.getFullYear();
    const mo = calendarDate.getMonth();
    const d = parseInt(newDayStr, 10);
    const mStr = String(mo + 1).padStart(2, '0');
    const dStr = String(d).padStart(2, '0');
    router.push(`/current-affairs/daily/${yr}-${mStr}-${dStr}`);
  };

  const prevMonth = () => {
    setCalendarDate(new Date(calendarDate.getFullYear(), calendarDate.getMonth() - 1, 1));
  };
  const nextMonth = () => {
    setCalendarDate(new Date(calendarDate.getFullYear(), calendarDate.getMonth() + 1, 1));
  };

  // Which language versions this article actually has
  const hasHindiVersion = !!(activeArticle?.content_hi || activeArticle?.title_hi) && activeArticle?.publish_target !== 'english';
  const hasEnglishVersion = !!(activeArticle?.content_en || activeArticle?.content) && activeArticle?.publish_target !== 'hindi' && currentEdition?.publish_target !== 'hindi';
  // The day has articles, but not the one in the link
  const articleMissing = !!currentArticleSlug && !activeArticle && !!currentEdition?.articles?.length;
  const canSwitchLanguage = hasHindiVersion && hasEnglishVersion;

  // Check if article should render in Hindi (explicit ?lang= wins over site locale)
  const isHindiArticle = useMemo(() => {
    const langParam = searchParams?.get('lang');
    if (activeArticle?.publish_target === 'hindi' || currentEdition?.publish_target === 'hindi') return true;
    if (langParam === 'hi') return true;
    if (langParam === 'en') return false;
    return locale === 'hi';
  }, [searchParams, activeArticle, currentEdition, locale]);

  const switchArticleLanguage = (lang: 'en' | 'hi') => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    // English is the default unless the site locale is Hindi, so only keep ?lang=en when it is needed
    if (lang === 'en' && locale !== 'hi') params.delete('lang');
    else params.set('lang', lang);
    const qs = params.toString();
    router.replace(`${window.location.pathname}${qs ? `?${qs}` : ''}`, { scroll: false });
  };

  const rawArticleContent = useMemo(() => {
    if (!activeArticle) return '';
    // Older AI drafts were saved as markdown; render them in the same HTML layout as manual articles
    if (isHindiArticle) {
      return sanitizeArticleHtml(stripMediaCredits(toHouseHtml(activeArticle.content_hi || activeArticle.content || '')));
    }
    return sanitizeArticleHtml(stripMediaCredits(toHouseHtml(activeArticle.content_en || activeArticle.content || activeArticle.content_hi || '')));
  }, [activeArticle, isHindiArticle]);

  // ══════════════════════════════════════════════════════════════════════════
  // DYNAMIC HTML HEADING & UNIQUE ID TOC PARSER
  // Parses rawArticleContent to extract H2/H3 headings and assign stable IDs
  // ══════════════════════════════════════════════════════════════════════════
  const { processedHtml, tocItems } = useMemo(() => {
    if (!rawArticleContent) {
      return { processedHtml: '', tocItems: [] };
    }

    try {
      const items: TocItem[] = [];
      const idCounts: Record<string, number> = {};

      // The CMS body often opens with the article title as an <h1>; the page header already shows it
      const norm = (v: string) => v.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
      const titles = [activeArticle?.title, activeArticle?.title_en, activeArticle?.title_hi].filter((t): t is string => !!t).map(norm);
      const bodyHtml = rawArticleContent.replace(/^\s*<h1[^>]*>([\s\S]*?)<\/h1>/i, (match: string, inner: string) => (
        titles.includes(norm(inner)) ? '' : match
      ));

      const headingRegex = /<h([1-4])([^>]*)>(.*?)<\/h\1>/gi;
      const htmlWithIds = bodyHtml.replace(headingRegex, (match: string, levelStr: string, attrs: string, innerHtml: string) => {
        const text = innerHtml.replace(/<[^>]+>/g, '').trim();
        if (!text) return match;

        let baseId = text
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/(^-|-$)/g, '');

        if (!baseId) baseId = 'heading';

        let uniqueId = baseId;
        if (idCounts[baseId]) {
          idCounts[baseId] += 1;
          uniqueId = `${baseId}-${idCounts[baseId]}`;
        } else {
          idCounts[baseId] = 1;
        }

        const level = parseInt(levelStr, 10) || 2;
        items.push({ id: uniqueId, text, level });

        const cleanAttrs = attrs.replace(/\sid="[^"]*"/gi, '');
        return `<h${levelStr}${cleanAttrs} id="${uniqueId}">${innerHtml}</h${levelStr}>`;
      });

      // "Also in News": each short note (an <h2> and its points) becomes its own box that
      // the reader can fold. Works for already-published days too, as it is done on display.
      const isAlsoInNews = /^also-in-news/i.test(String(activeArticle?.slug || ''))
        || (Array.isArray(activeArticle?.tags) && activeArticle!.tags!.includes('Also in News'));
      let finalHtml = htmlWithIds;
      if (isAlsoInNews) {
        const firstH2 = htmlWithIds.search(/<h2[\s>]/i);
        if (firstH2 !== -1) {
          // no cover photo on "Also in News": it is a list of short notes, not one story
          const intro = htmlWithIds.slice(0, firstH2).replace(/<div[^>]*class="[^"]*image-wrap-container[^"]*"[^>]*>\s*<img[^>]*>\s*<\/div>/gi, '');
          let rest = htmlWithIds.slice(firstH2);
          // The day's "Source:" line lists every note's links, so it stays below the boxes
          let outro = '';
          const src = rest.match(/<p[^>]*class="[^"]*\bfa-source\b[^"]*"[^>]*>[\s\S]*?<\/p>\s*$/i);
          if (src) { outro = src[0]; rest = rest.slice(0, rest.length - src[0].length); }
          const parts = rest.split(/(?=<h2[\s>])/i);
          const tagLabel = isHindiArticle ? 'परीक्षा उपयोगिता' : 'Exam Connect';
          const tagValue = isHindiArticle ? 'प्रीलिम्स' : 'Prelims';
          finalHtml = intro + '<div class="fa-news-boxes">' + parts.map((part) => {
            const m = part.match(/^(<h2[^>]*>[\s\S]*?<\/h2>)([\s\S]*)$/i);
            if (!m) return part;
            return `<details class="fa-news-box" open><summary>${m[1]}<span class="fa-news-chev" aria-hidden="true"></span></summary>`
              + `<div class="fa-news-body">${m[2]}<p class="fa-news-tag"><strong>${tagLabel}</strong> · ${tagValue}</p></div></details>`;
          }).join('') + '</div>' + outro;
        }
      }

      return {
        processedHtml: finalHtml,
        tocItems: items
      };
    } catch (err) {
      console.error('Error parsing headings for dynamic TOC:', err);
      return { processedHtml: rawArticleContent, tocItems: [] };
    }
  }, [rawArticleContent, activeArticle, isHindiArticle]);

  // Selected date formatted dynamically (No hardcoded fallback)
  const activeDateFormatted = useMemo(() => {
    const dStr = currentDateStr || currentEdition?.publishDate;
    if (!dStr) return null;
    const parts = dStr.split('-');
    if (parts.length !== 3) return dStr;
    const d = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  }, [currentDateStr, currentEdition]);

  const currentDayVal = useMemo(() => {
    const dStr = currentDateStr || currentEdition?.publishDate;
    if (dStr) {
      const parts = dStr.split('-');
      if (parts.length === 3) return String(parseInt(parts[2], 10));
    }
    return '1';
  }, [currentDateStr, currentEdition]);

  // Smooth Scroll Helper
  const scrollToHeading = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (mobileDrawerOpen) setMobileDrawerOpen(false);
    }
  };

  // Sidebar list follows ?topic= when the open edition has articles for it
  const topicArticles = (currentEdition?.articles || []).filter(a => articleMatchesTopic(a.category, topicParam));
  const sidebarTopicActive = !!topicParam && topicArticles.length > 0;
  const sidebarArticles = sidebarTopicActive ? topicArticles : (currentEdition?.articles || []);

  // "News Today" wordmark: our own mark for the daily section (stacked type, live dot, edition line)
  const renderMasthead = (compact = false) => (
    <Link
      href="/current-affairs/daily"
      aria-label="News Today"
      className={`group flex items-center gap-3 select-none ${compact ? '' : 'justify-center py-1'}`}
    >
      <span className={`relative grid place-items-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-md shadow-amber-500/25 ${compact ? 'w-10 h-10' : 'w-12 h-12'} transition-transform group-hover:-rotate-6`}>
        <Radio className={compact ? 'w-5 h-5' : 'w-6 h-6'} strokeWidth={2.4} />
        <span className="absolute -top-1 -right-1 flex w-3 h-3">
          <span className="absolute inline-flex w-full h-full rounded-full bg-red-500 opacity-60 motion-safe:animate-ping" />
          <span className="relative inline-flex w-3 h-3 rounded-full bg-red-500 ring-2 ring-white dark:ring-slate-900" />
        </span>
      </span>
      <span className="flex flex-col leading-none">
        {/* strong/small, not span: a site-wide "main span { font-size: inherit }" rule would cancel the sizes */}
        <strong className={`block font-heading font-black tracking-tight text-slate-900 dark:text-white ${compact ? 'text-xl' : 'text-[1.7rem]'}`}>
          NEWS <strong className="text-amber-500">TODAY</strong>
        </strong>
        <small className={`block mt-1.5 font-bold uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400 ${compact ? 'text-[9px]' : 'text-[10px]'}`}>
          {locale === 'hi' ? 'दैनिक समसामयिकी' : 'Daily Current Affairs'}
        </small>
      </span>
    </Link>
  );

  // Reusable Left Sidebar Content Renderer
  const renderSidebarContent = () => (
    <div className="space-y-6">

      {renderMasthead()}

      {/* 1. DYNAMIC CALENDAR WIDGET */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-white/10 p-4 sm:p-5 shadow-xs space-y-4 overflow-hidden">
        <div
          onClick={() => setCalendarExpanded(!calendarExpanded)}
          className="flex items-center justify-between cursor-pointer select-none"
        >
          <span className="text-xs font-black uppercase text-amber-600 dark:text-amber-400 tracking-wider flex items-center gap-1.5">
            <CalendarIcon className="w-4 h-4" />
            <span>{activeDateFormatted || (locale === 'hi' ? 'तिथि चुनें' : 'Select Date')}</span>
          </span>
          {calendarExpanded ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
        </div>

        {calendarExpanded && (
          <div className="space-y-3 pt-1">
            {/* Integrated Month/Year Dropdown Controls & Arrows (Zero Duplication & No Overflow) */}
            <div className="flex items-center justify-between gap-1 w-full min-w-0">
              <button
                onClick={prevMonth}
                className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors text-slate-600 dark:text-slate-300 cursor-pointer shrink-0"
                title="Previous Month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <div className="grid grid-cols-3 gap-1 min-w-0 flex-1">
                <select
                  value={String(calendarDate.getMonth())}
                  onChange={(e) => handleMonthChange(e.target.value)}
                  className="w-full min-w-0 px-1 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white font-extrabold text-[11px] outline-none focus:border-amber-500 cursor-pointer truncate"
                >
                  {MONTH_NAMES.map((mName, idx) => (
                    <option key={idx} value={String(idx)}>
                      {mName.slice(0, 3)}
                    </option>
                  ))}
                </select>

                <select
                  value={String(calendarDate.getFullYear())}
                  onChange={(e) => handleYearChange(e.target.value)}
                  className="w-full min-w-0 px-1 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white font-extrabold text-[11px] outline-none focus:border-amber-500 cursor-pointer truncate"
                >
                  {availableYears.map(yr => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </select>

                <select
                  value={currentDayVal}
                  onChange={(e) => handleDayChange(e.target.value)}
                  className="w-full min-w-0 px-1 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white font-extrabold text-[11px] outline-none focus:border-amber-500 cursor-pointer truncate"
                >
                  {Array.from({ length: new Date(calendarDate.getFullYear(), calendarDate.getMonth() + 1, 0).getDate() }, (_, i) => i + 1).map(d => (
                    <option key={d} value={String(d)}>
                      {String(d).padStart(2, '0')}
                    </option>
                  ))}
                </select>
              </div>

              <button
                onClick={nextMonth}
                className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors text-slate-600 dark:text-slate-300 cursor-pointer shrink-0"
                title="Next Month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Interactive Calendar Grid */}
            <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-slate-400">
              <span>Su</span><span>Mo</span><span>Tu</span><span>We</span><span>Th</span><span>Fr</span><span>Sa</span>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center">
              {calendarDays.map((item, idx) => {
                if (!item.day) return <div key={idx} className="h-8" />;

                return (
                  <button
                    key={idx}
                    onClick={() => {
                      if (item.dateStr) {
                        router.push(`/current-affairs/daily/${item.dateStr}`);
                        if (mobileDrawerOpen) setMobileDrawerOpen(false);
                      }
                    }}
                    className={`h-8 w-full rounded-xl text-xs font-bold flex flex-col items-center justify-center transition-all cursor-pointer relative ${
                      item.isSelected
                        ? 'bg-amber-500 text-slate-950 font-black shadow-md scale-105'
                        : item.hasEdition
                        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400 hover:bg-amber-500/25 border border-amber-500/30'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span>{item.day}</span>
                    {item.hasEdition && !item.isSelected && (
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500 absolute bottom-1" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* 2. SAME-DAY ARTICLES NAVIGATION (TODAY'S CA TOPICS) */}
      {currentEdition?.articles && currentEdition.articles.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-white/10 p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-white/5 pb-2.5">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-amber-500" />
              <h3 className="font-heading font-black text-xs uppercase tracking-wider text-slate-900 dark:text-white">
                {sidebarTopicActive
                  ? `${TOPIC_LABELS[topicParam][locale === 'hi' ? 'hi' : 'en']} (${sidebarArticles.length})`
                  : <>Today&apos;s Topics ({currentEdition.articles.length})</>}
              </h3>
            </div>
            {activeDateFormatted && (
              <span className="text-[9px] font-extrabold text-amber-700 dark:text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-md border border-amber-500/20">
                {activeDateFormatted}
              </span>
            )}
          </div>

          {sidebarTopicActive && (
            <button
              type="button"
              onClick={() => {
                const params = new URLSearchParams(window.location.search);
                params.delete('topic');
                const qs = params.toString();
                router.replace(`${window.location.pathname}${qs ? `?${qs}` : ''}`, { scroll: false });
              }}
              className="text-[11px] font-bold text-[#1E3A8A] dark:text-amber-400 hover:underline cursor-pointer"
            >
              {locale === 'hi' ? `सभी ${currentEdition.articles.length} विषय देखें →` : `Show all ${currentEdition.articles.length} topics →`}
            </button>
          )}

          <div className="space-y-1.5 pt-1 text-xs">
            {sidebarArticles.map((art, idx) => {
              const isSelected = activeArticle?.id === art.id || (activeArticle?.slug && activeArticle.slug === art.slug);
              return (
                <button
                  key={art.id || idx}
                  onClick={async () => {
                    setActiveArticle(art);
                    if (art.slug) {
                      const cacheKey = `${art.slug}_${locale}`;
                      if (articleCacheRef.current.has(cacheKey)) {
                        setActiveArticle(articleCacheRef.current.get(cacheKey)!);
                      } else {
                        const fullArt = await db.getDynamicCurrentAffairArticle(art.slug, false);
                        if (fullArt) {
                          articleCacheRef.current.set(cacheKey, fullArt);
                          setActiveArticle(fullArt);
                        }
                      }
                    }
                    if (art.slug && currentDateStr) {
                      const cat = art.category ? art.category.toLowerCase().replace(/\s+/g, '-') : 'general';
                      const langParam = isHindiArticle ? '?lang=hi' : (locale === 'hi' ? '?lang=en' : '');
                      router.push(`/current-affairs/daily/${currentDateStr}/${cat}/${art.slug}${langParam}`);
                    }
                    if (mobileDrawerOpen) setMobileDrawerOpen(false);
                  }}
                  className={`w-full text-left p-3 rounded-2xl font-bold transition-all flex items-start gap-2.5 leading-snug cursor-pointer ${
                    isSelected
                      ? 'bg-amber-500 text-slate-950 shadow-md scale-[1.01]'
                      : 'text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-slate-800/60 hover:bg-amber-500/10 hover:text-amber-600 border border-slate-200/60 dark:border-white/5'
                  }`}
                >
                  <span className={`text-[10px] font-black shrink-0 px-2 py-0.5 rounded-lg ${isSelected ? 'bg-slate-950 text-amber-400' : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'}`}>
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <div className="min-w-0 flex-1">
                    <span className="line-clamp-2">{isHindiArticle ? (art.title_hi || art.title) : (art.title_en || art.title)}</span>
                    {art.category && (
                      <span className={`text-[9px] font-extrabold block mt-0.5 uppercase tracking-wider ${isSelected ? 'text-slate-900/80' : 'text-slate-400 dark:text-slate-500'}`}>
                        {art.category}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 3. DYNAMIC INDEX / TABLE OF CONTENTS (PARSED FROM ARTICLE HTML HEADINGS) */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-white/10 p-5 shadow-xs space-y-3">
        <div
          onClick={() => setTocExpanded(!tocExpanded)}
          className="flex items-center justify-between cursor-pointer border-b border-slate-100 dark:border-white/5 pb-2.5 select-none"
        >
          <div className="flex items-center gap-2">
            <ListOrdered className="w-4 h-4 text-amber-500" />
            <h3 className="font-heading font-black text-xs uppercase tracking-wider text-slate-900 dark:text-white">
              Article Headings Index
            </h3>
          </div>
          {tocExpanded ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
        </div>

        {tocExpanded && (
          <div className="space-y-1 pt-1 text-xs">
            {tocItems.length === 0 ? (
              <p className="text-[11px] text-slate-400 italic px-2 py-1">
                Sub-headings will appear automatically as you read.
              </p>
            ) : (
              tocItems.map((item, idx) => (
                <button
                  key={item.id}
                  onClick={() => scrollToHeading(item.id)}
                  className={`w-full text-left px-3 py-2 rounded-xl font-medium transition-all flex items-start gap-2 leading-snug cursor-pointer ${
                    item.level === 3
                      ? 'pl-6 text-[11px] text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                      : 'text-slate-800 dark:text-slate-200 hover:bg-amber-500/10 hover:text-amber-700 dark:hover:text-amber-400 font-bold'
                  }`}
                >
                  <span className="text-[10px] font-black text-amber-500 shrink-0 mt-0.5">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <span className="line-clamp-2">{item.text}</span>
                </button>
              ))
            )}
          </div>
        )}
      </div>

    </div>
  );

  return (
    <div className={`${notoSans.variable} min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-body py-8 px-3 sm:px-6 lg:px-8 transition-colors duration-200`}>
      <div className="max-w-[1440px] mx-auto space-y-6">

        {/* Top Breadcrumbs */}
        <div className="no-print flex items-center justify-between text-xs text-slate-500 font-semibold border-b border-slate-200 dark:border-white/10 pb-4">
          <div className="flex items-center gap-2">
            <Link href="/" className="hover:text-amber-500 transition-colors">Home</Link>
            <ChevronRight className="w-3.5 h-3.5 text-slate-350" />
            <Link href="/current-affairs" className="hover:text-amber-500 transition-colors">Current Affairs</Link>
            {activeDateFormatted && (
              <>
                <ChevronRight className="w-3.5 h-3.5 text-slate-350" />
                <span className="text-slate-900 dark:text-white font-bold">{activeDateFormatted}</span>
              </>
            )}
          </div>

          <Link
            href="/current-affairs/daily/archive"
            className="flex items-center gap-1.5 text-amber-600 dark:text-amber-400 hover:underline font-bold"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>All Daily Archives</span>
          </Link>
        </div>

        {/* ═════════════════════════════════════════════════════════════════════
            MAIN LAYOUT GRID (DESKTOP: SIDEBAR + MAIN CONTENT)
        ═════════════════════════════════════════════════════════════════════ */}
        <div className="grid grid-cols-1 lg:grid-cols-[280px_minmax(0,1fr)] xl:grid-cols-[300px_minmax(0,1fr)] gap-6 xl:gap-8 items-start">

          {/* ════ LEFT SIDEBAR (DESKTOP) ════ */}
          <aside className="hidden lg:block lg:sticky lg:top-24 space-y-6">
            {renderSidebarContent()}
          </aside>

          {/* ════ MAIN ARTICLE CONTENT ════ */}
          <main className="min-w-0 space-y-6">
            <div className="lg:hidden no-print">{renderMasthead(true)}</div>

            {!loading && (!currentEdition || !activeArticle) ? (
              <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-white/10 p-8 sm:p-12 text-center space-y-5 shadow-xs">
                <div className="w-16 h-16 rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center mx-auto border border-amber-500/20">
                  <CalendarIcon className="w-8 h-8" />
                </div>
                <div className="space-y-2">
                  <h2 className="text-xl sm:text-2xl font-heading font-black text-slate-900 dark:text-white">
                    {articleMissing
                      ? (locale === 'hi' ? 'यह लेख उपलब्ध नहीं है' : 'Article Not Found')
                      : locale === 'hi'
                      ? `${activeDateFormatted || 'इस तिथि'} के लिए कोई समसामयिकी उपलब्ध नहीं है`
                      : `No Current Affairs Available for ${activeDateFormatted || 'Selected Date'}`}
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed font-medium">
                    {articleMissing
                      ? (locale === 'hi'
                        ? 'यह लेख हटा दिया गया है या इसका लिंक बदल गया है। कृपया इस दिन के अन्य विषय चुनें या नवीनतम उपलब्ध संस्करण देखें।'
                        : 'This article was removed or its link has changed. Please pick another topic from this day or view the latest available edition.')
                      : locale === 'hi'
                      ? 'इस चुनी गई तारीख के लिए कोई करंट अफेयर्स प्रकाशित नहीं किया गया है। कृपया कैलेंडर से कोई अन्य तारीख चुनें या नवीनतम उपलब्ध संस्करण देखें।'
                      : 'There are no published current affairs articles for this specific date. Please select another date from the calendar or view the latest available edition.'}
                  </p>
                </div>

                <div className="pt-2 flex flex-wrap justify-center gap-3">
                  {editions.length > 0 && (
                    <button
                      onClick={() => {
                        const sorted = [...editions].sort((a, b) => b.publishDate.localeCompare(a.publishDate));
                        if (sorted[0]?.publishDate) {
                          router.push(`/current-affairs/daily/${sorted[0].publishDate}`);
                        }
                      }}
                      className="px-5 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black rounded-xl text-xs transition-all shadow-md cursor-pointer flex items-center gap-2"
                    >
                      <Clock className="w-4 h-4" />
                      <span>{locale === 'hi' ? 'नवीनतम उपलब्ध संस्करण देखें' : 'View Latest Available Edition'}</span>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <>
                {/* 0. UNIFIED SHARED PRINT / PDF LETTERHEAD */}
                <PdfLetterhead
                  type="CURRENT_AFFAIRS"
                  date={activeDateFormatted || currentDateStr}
                />

                {/* 1. ARTICLE HEADER BANNER */}
                <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-white/10 p-6 sm:p-8 space-y-4 shadow-xs print:p-0 print:m-0 print:space-y-2">
                  <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-white/5 pb-3">
                    <div className="flex flex-wrap gap-2 items-center text-xs">
                      {activeArticle?.category && (
                        <span className="px-2.5 py-1 rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-400 text-[10px] font-black uppercase tracking-wider border border-amber-500/20">
                          {activeArticle.category}
                        </span>
                      )}
                      {activeDateFormatted && (
                        <span className="px-3 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold flex items-center gap-1.5 border border-slate-200 dark:border-white/5">
                          <CalendarIcon className="w-3.5 h-3.5 text-amber-500" />
                          <span>{activeDateFormatted}</span>
                        </span>
                      )}
                      {activeArticle?.readingTime && (
                        <span className="px-3 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold flex items-center gap-1.5 border border-slate-200 dark:border-white/5">
                          <Clock className="w-3.5 h-3.5 text-amber-500" />
                          <span>{activeArticle.readingTime}</span>
                        </span>
                      )}
                    </div>

                    {/* Language switch, Share and Download PDF Buttons */}
                    <div className="flex flex-wrap items-center gap-2 no-print">
                      {canSwitchLanguage && (
                        <div
                          role="group"
                          aria-label="Article language"
                          className="inline-flex p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-white/10"
                        >
                          {([
                            { key: 'en', label: 'EN' },
                            { key: 'hi', label: 'हिंदी' },
                          ] as const).map(({ key, label }) => {
                            const active = (key === 'hi') === isHindiArticle;
                            return (
                              <button
                                key={key}
                                type="button"
                                aria-pressed={active}
                                lang={key}
                                onClick={() => { if (!active) switchArticleLanguage(key); }}
                                className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                                  active
                                    ? 'bg-[#1E3A8A] text-white shadow-xs'
                                    : 'text-slate-600 dark:text-slate-300 hover:text-[#1E3A8A] dark:hover:text-amber-400'
                                }`}
                              >
                                {label}
                              </button>
                            );
                          })}
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={handleShare}
                        className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-800 hover:bg-amber-500 hover:text-white dark:hover:bg-amber-500 text-xs font-bold text-slate-700 dark:text-slate-300 transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
                        title="Share this article"
                      >
                        {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Share2 className="w-3.5 h-3.5 text-amber-500" />}
                        <span>{copied ? 'Link Copied!' : 'SHARE'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleDownloadPdf}
                        className="px-3 py-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500 hover:text-slate-950 text-xs font-black text-amber-700 dark:text-amber-400 transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
                        title="Download Watermarked PDF"
                      >
                        <Download className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                        <span>DOWNLOAD PDF</span>
                      </button>
                    </div>
                  </div>

                  <h1 lang={isHindiArticle ? 'hi' : undefined} className="ca-title text-slate-900 dark:text-white pt-1">
                    {(isHindiArticle ? (activeArticle?.title_hi || activeArticle?.title) : (activeArticle?.title_en || activeArticle?.title)) || (loading ? 'Loading Article...' : 'Current Affairs Article')}
                  </h1>

                  {activeArticle?.slug && processedHtml && (
                    <ArticleStudyTools
                      key={`${activeArticle.slug}-${isHindiArticle ? 'hi' : 'en'}`}
                      slug={activeArticle.slug}
                      title={(isHindiArticle ? (activeArticle.title_hi || activeArticle.title) : (activeArticle.title_en || activeArticle.title)) || ''}
                      url={`/current-affairs/daily/${currentDateStr || currentEdition?.publishDate || ''}/${(activeArticle.category || 'general').toLowerCase().replace(/\s+/g, '-')}/${activeArticle.slug}${isHindiArticle ? '?lang=hi' : ''}`}
                      date={currentDateStr || currentEdition?.publishDate}
                      lang={isHindiArticle ? 'hi' : 'en'}
                      contentRef={articleBodyRef}
                      contentVersion={processedHtml}
                    />
                  )}
                </div>

                {/* 2. CMS ARTICLE BODY CONTENT (PARSED HTML WITH DYNAMIC HEADING IDS) */}
                <div lang={isHindiArticle ? 'hi' : undefined} className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-white/10 p-6 sm:p-10 space-y-6 shadow-xs">
                  {processedHtml ? (
                    <div
                      ref={articleBodyRef}
                      className="article-prose-container ca-article prose max-w-none [&_:is(h1,h2,h3,h4)]:scroll-mt-28"
                      dangerouslySetInnerHTML={{ __html: processedHtml }}
                    />
                  ) : (
                    <div className="py-12 text-center space-y-3">
                      <FileText className="w-12 h-12 text-slate-300 dark:text-slate-700 mx-auto" />
                      <p className="text-xs text-slate-500 font-semibold">
                        {loading ? 'Fetching article content...' : 'Content for this article is being published shortly.'}
                      </p>
                    </div>
                  )}

                  {activeArticle?.id && processedHtml && <TopicQuizLink key={activeArticle.id} articleId={activeArticle.id} lang={isHindiArticle ? 'hi' : 'en'} />}

                  {/* 3. TAGS AT BOTTOM (EXCLUSIVELY) */}
                  {activeArticle?.tags && activeArticle.tags.length > 0 && (
                    <div className="pt-6 border-t border-slate-100 dark:border-white/5 flex flex-wrap gap-2 items-center text-xs">
                      <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 shrink-0 flex items-center gap-1">
                        <Tag className="w-3 h-3" /> Tags:
                      </span>
                      {activeArticle.tags.map(t => (
                        <span
                          key={t}
                          className="px-3 py-1 rounded-xl bg-amber-500/10 text-amber-700 dark:text-amber-400 font-bold border border-amber-500/20 text-xs"
                        >
                          #{t.replace(/^#/, '')}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}

          </main>

        </div>

      </div>

      {/* ═════════════════════════════════════════════════════════════════════
          MOBILE FLOATING NAVIGATION TRIGGER & DRAWER
      ═════════════════════════════════════════════════════════════════════ */}
      <div className="lg:hidden fixed bottom-6 left-4 z-50">
        <button
          onClick={() => setMobileDrawerOpen(true)}
          className="px-5 py-3 rounded-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-heading font-black text-xs shadow-xl flex items-center gap-2 transition-all hover:scale-105 cursor-pointer border border-amber-400"
        >
          <Menu className="w-4 h-4" />
          <span>Calendar &amp; Index</span>
        </button>
      </div>

      {/* Mobile Drawer Modal Overlay */}
      {mobileDrawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex justify-end">
          <div className="w-full max-w-sm bg-white dark:bg-slate-950 h-full overflow-y-auto p-6 space-y-6 shadow-2xl relative">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-white/10 pb-4">
              <span className="font-heading font-black text-sm text-slate-900 dark:text-white uppercase tracking-wider">
                Article Navigation
              </span>
              <button
                onClick={() => setMobileDrawerOpen(false)}
                className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {renderSidebarContent()}
          </div>
        </div>
      )}

    </div>
  );
}

/* eslint-disable @next/next/no-img-element */
'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  ArrowRight, ChevronDown, ChevronLeft, ChevronRight,
  Globe, Search, X, Newspaper,
  BookOpen, HelpCircle, Download, Target,
  Play, MessageCircle
} from 'lucide-react';
import { db, DynamicCurrentAffairEdition, CurrentAffairCompilation } from '@/services/db';
import { useLocale } from '@/context/LocaleContext';
import ShareButton from '@/components/ShareButton';
import HeadlineTicker from '@/components/HeadlineTicker';

function formatDisplayDate(dateStr: string): string {
  const d = new Date(dateStr + 'T00:00:00');
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

interface YoutubeVideo {
  id?: string;
  videoId?: string;
  youtubeVideoId?: string;
  title?: string;
  thumbnail?: string;
  publishedAt?: string;
}

interface AutoQuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation?: string;
}

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000';

function resolveMediaUrl(url?: string): string {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:')) return url;
  return `${BACKEND_URL}/${url.replace(/^\//, '')}`;
}

function extractArticleImage(art: { media?: Array<{ url?: string }>; content?: string; content_hi?: string; imageUrl?: string; coverImage?: string; thumbnail?: string }): string {
  const direct = art.media?.[0]?.url || art.imageUrl || art.coverImage || art.thumbnail || '';
  if (direct) return resolveMediaUrl(direct);
  const html = art.content || art.content_hi || '';
  const match = html.match(/<img[^>]+src=["']([^"']+)["']/i);
  return match?.[1] ? resolveMediaUrl(match[1]) : '';
}

export default function CurrentAffairsLanding() {
  const { locale, setLocale } = useLocale();
  const [editions, setEditions] = useState<DynamicCurrentAffairEdition[]>([]);
  const [compilations, setCompilations] = useState<CurrentAffairCompilation[]>([]);
  const [videos, setVideos] = useState<YoutubeVideo[]>([]);
  const [autoQuizQuestions, setAutoQuizQuestions] = useState<AutoQuizQuestion[]>([]);
  const [quizIdx, setQuizIdx] = useState<number>(0);
  const [quizPick, setQuizPick] = useState<number | null>(null);
  const [activeTopic, setActiveTopic] = useState<'all' | 'editorials' | 'national' | 'international' | 'bihar' | 'up' | 'arunachal'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [openMenu, setOpenMenu] = useState<number | null>(null);
  const [hlOffset, setHlOffset] = useState<number>(0);

  useEffect(() => {
    if (locale !== 'en') {
      setLocale('en', true);
    }
    Promise.all([
      db.getDynamicCurrentAffairsEditions(false).catch(() => []),
      db.getCompilations().catch(() => []),
      db.getYoutubeVideos(3, 1, '').catch(() => ({ videos: [] })),
      db.getTodayDailyQuiz().catch(() => null),
      db.getPreviousDailyQuizzes().catch(() => []),
    ]).then(([edList, compList, vidRes, todayQuiz, prevQuizzes]) => {
      setEditions(edList || []);
      setCompilations(compList || []);
      setVideos(((vidRes?.videos as YoutubeVideo[]) || []).map((v) => ({ ...v, videoId: v.videoId || v.youtubeVideoId })));

      const quizSource = todayQuiz && Array.isArray(todayQuiz.questions) && todayQuiz.questions.length > 0
        ? todayQuiz
        : (Array.isArray(prevQuizzes) ? prevQuizzes.find((q) => Array.isArray(q?.questions) && q.questions.length > 0) : null);

      if (quizSource && Array.isArray(quizSource.questions)) {
        const mapped: AutoQuizQuestion[] = quizSource.questions
          .slice(0, 5)
          .map((q: { id?: string; question?: string; title?: string; options?: string[]; correctAnswer?: number; correctIndex?: number; answer?: number; explanation?: string }, i: number) => ({
            id: q.id || `aq-${i}`,
            question: q.question || q.title || '',
            options: Array.isArray(q.options) ? q.options : [],
            correctIndex: typeof q.correctIndex === 'number' ? q.correctIndex : (typeof q.correctAnswer === 'number' ? q.correctAnswer : (typeof q.answer === 'number' ? q.answer : 0)),
            explanation: q.explanation || '',
          }))
          .filter((q: AutoQuizQuestion) => q.question && q.options.length >= 2);
        setAutoQuizQuestions(mapped);
      }
    });
  }, [locale, setLocale]);

  const publishedDatesList = useMemo(() => {
    const datesSet = new Set<string>();
    editions.forEach((ed) => {
      if (ed.publishDate) datesSet.add(ed.publishDate);
    });
    return Array.from(datesSet).sort((a, b) => b.localeCompare(a));
  }, [editions]);

  const latestDailyHref = useMemo(() => {
    const latest = [...editions]
      .filter((e) => (e.publish_target || 'both') !== 'hindi')
      .sort((a, b) => (b.publishDate || '').localeCompare(a.publishDate || ''))[0];
    if (!latest?.publishDate) return '/current-affairs/daily';
    return `/current-affairs/daily?date=${latest.publishDate}`;
  }, [editions]);

  const allArticles = useMemo(() => {
    const list: Array<{
      title: string;
      summary: string;
      date: string;
      category: string;
      slug: string;
      tags: string[];
      subjects: string[];
      imageUrl: string;
    }> = [];

    [...editions]
      .sort((a, b) => (b.publishDate || '').localeCompare(a.publishDate || ''))
      .forEach((ed) => {
        (ed.articles || []).forEach((art) => {
          const target = art.publish_target || ed.publish_target || 'both';
          if (target === 'hindi') return;
          if (!art.title) return;
          list.push({
            title: art.title,
            summary: art.summary || '',
            date: ed.publishDate || '',
            category: (art.category || 'NATIONAL').toUpperCase(),
            slug: art.slug || '',
            tags: art.tags || [],
            subjects: art.subjects || [],
            imageUrl: extractArticleImage(art),
          });
        });
      });

    return list;
  }, [editions]);

  const filteredArticles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allArticles.filter((art) => {
      const cat = art.category.toLowerCase();
      const matchesTopic =
        activeTopic === 'all' ||
        cat === activeTopic ||
        (activeTopic === 'editorials' && (cat === 'editorial' || cat === 'editorials' || cat === 'mains'));
      const matchesDate = !selectedDate || art.date === selectedDate;
      const matchesQuery =
        !q ||
        art.title.toLowerCase().includes(q) ||
        cat.includes(q) ||
        art.tags.some((tg) => tg.toLowerCase().includes(q));
      return matchesTopic && matchesDate && matchesQuery;
    });
  }, [allArticles, activeTopic, selectedDate, searchQuery]);

  const highlights = useMemo(() => {
    if (filteredArticles.length === 0) return [];
    const safeOffset = hlOffset >= filteredArticles.length ? 0 : hlOffset;
    return filteredArticles.slice(safeOffset, safeOffset + 2);
  }, [filteredArticles, hlOffset]);

  const newsUpdates = useMemo(
    () => (filteredArticles.slice(4, 9).length > 0 ? filteredArticles.slice(4, 9) : filteredArticles.slice(0, 5)),
    [filteredArticles]
  );

  const editorialArticles = useMemo(() => {
    const eds = allArticles.filter((a) => {
      const c = a.category.toLowerCase();
      return c === 'editorial' || c === 'editorials' || c === 'mains';
    });
    return eds.slice(0, 4);
  }, [allArticles]);

  const trendingTags = useMemo(() => {
    const set = new Set<string>();
    allArticles.forEach((a) => a.tags.forEach((tg) => tg.trim() && set.add(tg.trim())));
    return Array.from(set).slice(0, 5);
  }, [allArticles]);

  const latestDownloads = useMemo(() => {
    if (compilations.length > 0) {
      return compilations.slice(0, 5).map((c) => ({
        title: c.title || c.periodKey || 'Current Affairs Compilation',
        kind: (c.type || 'PDF').toUpperCase(),
        href: `/current-affairs/compilation/${encodeURIComponent(c.id)}`,
      }));
    }
    return editions.slice(0, 5).map((ed) => ({
      title: `News Today — ${formatDisplayDate(ed.publishDate)}`,
      kind: 'Daily',
      href: `/current-affairs/daily?date=${ed.publishDate}`,
    }));
  }, [compilations, editions]);

  const orbitMenus = [
    {
      title: 'Current Affairs',
      cap: 'News Today, Editorials',
      live: true,
      cols: [
        { h: 'Daily', items: [{ t: 'News Today', href: latestDailyHref }, { t: 'Editorial Analysis', href: '/current-affairs/daily?topic=editorials' }] },
        { h: 'By Subject', items: [{ t: 'National Affairs', href: '/current-affairs/daily?topic=national' }, { t: 'International Relations', href: '/current-affairs/daily?topic=international' }] },
      ],
    },
    {
      title: 'Smart Practice',
      cap: 'Quiz, answer writing',
      cols: [
        { h: 'Test Your Knowledge', items: [{ t: 'Daily Quiz', href: '/daily-quiz' }] },
      ],
    },
    {
      title: 'Videos',
      cap: 'Daily news videos',
      cols: [
        { h: 'YouTube & Explainers', items: [{ t: 'All Current Affairs Videos', href: '/current-affairs/videos' }] },
      ],
    },
    {
      title: 'Downloads & Archives',
      cap: 'Daily & monthly PDFs',
      cols: [
        { h: 'Periodic Editions', items: [{ t: 'Weekly Focus', href: '/current-affairs/weekly' }, { t: 'Monthly Magazine', href: '/current-affairs/monthly' }, { t: 'ORBIT 360° Yearly', href: '/current-affairs/yearly' }, { t: 'Magazines and PDFs', href: '/current-affairs/documents' }, { t: 'All Downloads', href: '/downloads' }] },
      ],
    },
    {
      title: 'State Specials',
      cap: 'Bihar, UP, Arunachal',
      cols: [
        { h: 'State Editions', items: [{ t: 'Bihar Special', href: '/current-affairs/daily?topic=bihar' }, { t: 'UP Special', href: '/current-affairs/daily?topic=up' }, { t: 'Arunachal Special', href: '/current-affairs/daily?topic=arunachal' }] },
      ],
    },
  ];

  const todayStr = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  const monthLabel = publishedDatesList[0]
    ? new Date(publishedDatesList[0] + 'T00:00:00').toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
    : new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  const highlightGradients = [
    'from-slate-900 via-amber-950/90 to-slate-950',
    'from-slate-900 via-emerald-950/90 to-slate-950',
    'from-slate-900 via-blue-950/90 to-slate-950',
    'from-slate-900 via-rose-950/90 to-slate-950',
  ];

  return (
    <div className="min-h-screen bg-white dark:bg-[#0B0F19] text-[#111] dark:text-slate-100">
      {/* ── 1. ORBIT 360° Slim Dark Top Sub-Nav ── */}
      <div className="relative z-30">
        <div className="bg-[#111] text-white border-b border-white/10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4 sm:gap-5">
              <a href="https://orbit360.in" target="_blank" rel="noopener" aria-label="Open Orbit360, daily current affairs" title="orbit360.in" className="group flex items-center gap-2.5 pr-3 border-r border-white/15 rounded-md hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#F28C00]">
                <Image
                  src="/fa-logo-mark.png"
                  alt="Final Attempt"
                  width={34}
                  height={34}
                  className="w-8 h-8 rounded-full object-cover bg-white p-0.5 shrink-0"
                />
                <div className="leading-tight">
                  <span className="block text-sm font-black tracking-wide text-[#F28C00] group-hover:underline underline-offset-2">ORBIT 360° <span aria-hidden="true">↗</span></span>
                  <span className="block text-[10px] text-slate-300">Current Affairs</span>
                </div>
              </a>

              {orbitMenus.map((m, idx) => (
                <button
                  key={m.title}
                  type="button"
                  onClick={() => setOpenMenu(openMenu === idx ? null : idx)}
                  className={`text-left py-1 border-b-2 transition-colors cursor-pointer ${
                    openMenu === idx ? 'border-[#F28C00] text-[#F28C00]' : 'border-transparent text-slate-100 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-1.5 text-xs sm:text-sm font-bold">
                    {m.live && <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />}
                    <span>{m.title}</span>
                    <ChevronDown className="w-3.5 h-3.5" />
                  </span>
                  <span className="hidden lg:block text-[10px] text-slate-400">{m.cap}</span>
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2.5 flex-1 sm:flex-initial justify-end">
              <div className="relative flex-1 sm:w-56">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search topics, schemes, places..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-8 pr-7 py-1.5 rounded-xl bg-white text-slate-900 placeholder-slate-500 text-xs font-medium outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-900 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="inline-flex items-center rounded-xl border border-white/15 bg-white/5 p-0.5 shrink-0" role="group" aria-label="Language">
                <button
                  type="button"
                  onClick={() => setLocale('en', true)}
                  className="px-3 py-1 rounded-lg bg-[#F28C00] text-[#111] text-xs font-extrabold cursor-pointer"
                >
                  English
                </button>
                <Link
                  href="/current-affairs-hindi"
                  onClick={() => setLocale('hi', true)}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-white hover:text-[#F28C00] text-xs font-bold transition-colors"
                >
                  <Globe className="w-3 h-3" />
                  <span>हिंदी</span>
                </Link>
              </div>
            </div>
          </div>
        </div>

        {openMenu !== null && (
          <div className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border-b border-slate-200 dark:border-white/10 shadow-xl">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 flex flex-wrap items-start justify-between gap-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 flex-1">
                {orbitMenus[openMenu].cols.map((col) => (
                  <div key={col.h} className="space-y-2">
                    <div className="text-[11px] font-black uppercase tracking-wider text-[#8B1A2B] dark:text-amber-400">
                      {col.h}
                    </div>
                    <div className="divide-y divide-slate-200 dark:divide-white/10">
                      {col.items.map((item) => (
                        <Link
                          key={item.t}
                          href={item.href}
                          onClick={() => setOpenMenu(null)}
                          className="block py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:text-[#F28C00] transition-colors"
                        >
                          {item.t} →
                        </Link>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setOpenMenu(null)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/15 bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-bold cursor-pointer"
              >
                Close ✕
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ── 2. Quick-Action 4-Card Strip (#FFF6E8 in Light, dark:bg-slate-900/70 in Dark) ── */}
      <section className="bg-[#FFF6E8] dark:bg-slate-900/70 border-b border-[#f0e2c8] dark:border-white/10 py-6">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-4">
            {/* News Today Card (Amber Gradient + Exclusive Glare Flash) */}
            <div className="lg:col-span-5 relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#F28C00] to-[#FFB443] text-[#111] p-5 pb-0 flex flex-col justify-between shadow-md">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/55 to-transparent animate-exclusive-glare z-20"
              />
              <div className="space-y-3 relative z-10">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 bg-[#111] text-white rounded-full px-2.5 py-0.5 text-[11px] font-black">
                    <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                    LIVE
                  </span>
                  <span className="bg-white/60 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold">
                    TODAY · {publishedDatesList[0] ? formatDisplayDate(publishedDatesList[0]) : todayStr}
                  </span>
                  {/* {filteredArticles.length > 0 && (
                    <span className="bg-[#E0242C] text-white rounded-md px-2 py-0.5 text-[10px] font-black">
                      {filteredArticles.length} NEW
                    </span>
                  )} */}
                </div>

                <div className="flex items-center gap-3.5">
                  <div className="w-14 h-14 shrink-0 rounded-2xl bg-[#111] text-[#F28C00] flex items-center justify-center">
                    <Newspaper className="w-7 h-7" />
                  </div>
                  <div>
                    <h1 className="text-2xl font-heading font-black leading-tight">News Today</h1>
                    <p className="text-xs font-medium text-[#111]/85">
                      Today&apos;s important news, explained — updated every morning.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Link
                    href={latestDailyHref}
                    className="inline-flex items-center gap-1.5 bg-[#111] hover:bg-slate-800 text-white rounded-xl px-3.5 py-2 text-xs font-extrabold transition-colors"
                  >
                    <span>Read today&apos;s news</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                  <ShareButton
                    title="News Today — Daily Current Affairs | Final Attempt"
                    text="Read today's UPSC, BPSC & State PCS Current Affairs on Final Attempt:"
                    url={latestDailyHref}
                    variant="compact"
                  />
                </div>
              </div>

              <div className="mt-4 -mx-5">
                <HeadlineTicker
                  items={filteredArticles.slice(0, 6).map((a) => ({
                    href: `/current-affairs/daily/${a.date}/${a.category.toLowerCase()}/${a.slug}`,
                    title: a.title,
                  }))}
                />
              </div>
            </div>

            {/* Editorial Analysis Card */}
            <Link
              href="/current-affairs/daily?topic=editorials"
              className="lg:col-span-2 bg-white dark:bg-slate-900 border border-[#eadfcd] dark:border-white/10 hover:border-[#F28C00] rounded-2xl p-4 flex flex-col justify-between gap-2 transition-all hover:-translate-y-0.5 shadow-xs"
            >
              <div className="space-y-1.5">
                <div className="w-10 h-10 rounded-xl bg-[#FFE8EC] dark:bg-rose-500/15 text-[#8B1A2B] dark:text-rose-400 flex items-center justify-center">
                  <BookOpen className="w-5 h-5" />
                </div>
                <div className="text-[11px] font-extrabold text-[#8B1A2B] dark:text-rose-400">Daily</div>
                <h2 className="text-base font-heading font-black">Editorial Analysis</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">Today&apos;s key editorials for Mains.</p>
              </div>
              <span className="text-xs font-extrabold pt-2">Read →</span>
            </Link>

            {/* Daily Quiz Dark Card */}
            <Link
              href="/daily-quiz"
              className="lg:col-span-3 bg-[#111] text-white border border-white/10 hover:border-[#F28C00] rounded-2xl p-4 flex flex-col justify-between gap-2 transition-all hover:-translate-y-0.5 shadow-md"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <div className="w-10 h-10 rounded-xl bg-[#2a2a2a] text-[#F28C00] flex items-center justify-center">
                    <HelpCircle className="w-5 h-5" />
                  </div>
                  <span className="bg-[#F28C00] text-[#111] rounded-md px-2 py-0.5 text-[10px] font-black">NEW</span>
                </div>
                <div className="text-[11px] font-extrabold text-[#F28C00]">Daily · 10 Qs</div>
                <h2 className="text-base font-heading font-black">Daily Quiz</h2>
                <p className="text-xs text-slate-300">10 questions on today&apos;s news.</p>
              </div>
              <span className="text-xs font-extrabold text-[#F28C00] pt-2">Start quiz →</span>
            </Link>

            {/* Monthly Magazine Card */}
            <Link
              href="/current-affairs/monthly"
              className="lg:col-span-2 bg-white dark:bg-slate-900 border border-[#eadfcd] dark:border-white/10 hover:border-[#F28C00] rounded-2xl p-4 flex flex-col justify-between gap-2 transition-all hover:-translate-y-0.5 shadow-xs"
            >
              <div className="space-y-1.5">
                <div className="w-10 h-10 rounded-xl bg-[#FFF0D9] dark:bg-amber-500/15 text-[#B45F00] dark:text-amber-400 flex items-center justify-center">
                  <Download className="w-5 h-5" />
                </div>
                <div className="text-[11px] font-extrabold text-[#8B1A2B] dark:text-amber-400">Monthly</div>
                <h2 className="text-base font-heading font-black">Monthly Magazine</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">Consolidated PDF &amp; ORBIT 360°.</p>
              </div>
              <span className="text-xs font-extrabold pt-2">Open →</span>
            </Link>
          </div>
        </div>
      </section>

      {/* ── 3. Filter Pills + News Today by Date Strip ── */}
      <section className="border-b border-[#eee] dark:border-white/10 py-3.5">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { key: 'all', label: 'All topics' },
                { key: 'editorials', label: 'Editorials' },
                { key: 'national', label: 'National' },
                { key: 'international', label: 'International' },
                { key: 'bihar', label: 'Bihar' },
                { key: 'up', label: 'UP' },
                { key: 'arunachal', label: 'Arunachal' },
              ] as const
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setActiveTopic(item.key);
                  setHlOffset(0);
                }}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
                  activeTopic === item.key
                    ? 'bg-[#111] text-white border-[#111] dark:bg-[#F28C00] dark:text-[#111] dark:border-[#F28C00]'
                    : 'bg-transparent border-slate-300 dark:border-white/20 hover:border-[#F28C00]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {publishedDatesList.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="text-xs text-slate-500 dark:text-slate-400 mr-1 leading-tight">
                <b className="text-[#111] dark:text-white block">News Today by date</b>
                <span>{monthLabel}</span>
              </div>
              {publishedDatesList.slice(0, 7).map((dt) => {
                const dObj = new Date(dt + 'T00:00:00');
                const wk = isNaN(dObj.getTime()) ? '' : dObj.toLocaleDateString('en-US', { weekday: 'short' });
                const dayNum = isNaN(dObj.getTime()) ? dt : String(dObj.getDate());
                const isSel = selectedDate === dt;
                return (
                  <button
                    key={dt}
                    type="button"
                    onClick={() => {
                      setSelectedDate(isSel ? '' : dt);
                      setHlOffset(0);
                    }}
                    className={`w-11 py-1 rounded-xl border text-center transition-colors cursor-pointer ${
                      isSel
                        ? 'bg-[#111] text-white border-[#111] dark:bg-[#F28C00] dark:text-[#111] dark:border-[#F28C00]'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-white/15 hover:border-[#F28C00]'
                    }`}
                  >
                    <span className="block text-[10px] opacity-75">{wk}</span>
                    <span className="block text-sm font-black leading-tight">{dayNum}</span>
                  </button>
                );
              })}
              <Link href="/current-affairs/daily" className="text-xs font-extrabold hover:text-[#F28C00] ml-1.5">
                Archive →
              </Link>
            </div>
          )}
        </div>
      </section>

      {/* ── 4. Highlights (2 image cards) + Trending + Right Aside ── */}
      <section className="py-7">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-2xl sm:text-3xl font-heading font-black tracking-tight">Highlights</h2>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Previous"
                  onClick={() => setHlOffset((prev) => Math.max(0, prev - 2))}
                  className="w-9 h-9 rounded-xl bg-[#111] dark:bg-slate-800 text-white flex items-center justify-center cursor-pointer hover:bg-[#F28C00] hover:text-[#111] transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label="Next"
                  onClick={() => setHlOffset((prev) => (prev + 2 < filteredArticles.length ? prev + 2 : 0))}
                  className="w-9 h-9 rounded-xl bg-[#111] dark:bg-slate-800 text-white flex items-center justify-center cursor-pointer hover:bg-[#F28C00] hover:text-[#111] transition-colors"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {highlights.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {highlights.map((art, i) => (
                  <div
                    key={i}
                    className="relative rounded-2xl overflow-hidden flex flex-col bg-[#111] text-white shadow-md hover:shadow-2xl hover:-translate-y-1 transition-all duration-300 border border-white/10 group"
                  >
                    <Link href={`/current-affairs/daily/${art.date}/${art.category.toLowerCase()}/${art.slug}`} className="flex flex-col flex-1">
                      <div className={`relative aspect-video overflow-hidden bg-gradient-to-br ${highlightGradients[i % highlightGradients.length]}`}>
                        {art.imageUrl ? (
                          <img
                            src={art.imageUrl}
                            alt={art.title}
                            loading="lazy"
                            className="absolute inset-0 w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                          />
                        ) : (
                          <svg
                            viewBox="0 0 240 135"
                            aria-hidden="true"
                            className="absolute inset-0 w-full h-full opacity-40 pointer-events-none"
                          >
                            <defs>
                              <linearGradient id={`hl-g-${i}`} x1="0" y1="0" x2="1" y2="1">
                                <stop offset="0%" stopColor="#F28C00" stopOpacity="0.65" />
                                <stop offset="100%" stopColor="#8B1A2B" stopOpacity="0.25" />
                              </linearGradient>
                            </defs>
                            <polygon points="120,10 175,38 120,66 65,38" fill={`url(#hl-g-${i})`} stroke="#F28C00" strokeOpacity="0.45" />
                            <polygon points="65,38 120,66 120,120 65,92" fill="#111827" fillOpacity="0.55" stroke="#F28C00" strokeOpacity="0.25" />
                            <polygon points="175,38 120,66 120,120 175,92" fill="#0F172A" fillOpacity="0.7" stroke="#F28C00" strokeOpacity="0.35" />
                          </svg>
                        )}
                      </div>
                      <div className="p-4 pr-14 flex flex-col gap-1.5">
                        <span className="text-[11px] font-semibold text-slate-300">{formatDisplayDate(art.date)}</span>
                        <h3 className="text-base font-heading font-bold leading-snug line-clamp-2 group-hover:text-[#F28C00] transition-colors">
                          {art.title}
                        </h3>
                      </div>
                    </Link>
                    <div className="absolute bottom-3 right-3 z-10">
                      <ShareButton
                        title={art.title}
                        url={`/current-affairs/daily/${art.date}/${art.category.toLowerCase()}/${art.slug}`}
                        variant="icon"
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-10 text-center border border-slate-200 dark:border-white/10 rounded-2xl text-xs text-slate-500">
                No articles match the current filter.
              </div>
            )}

            {/* Trending Strip */}
            {trendingTags.length > 0 && (
              <div className="border border-[#eee] dark:border-white/10 rounded-2xl px-4 py-3 flex flex-wrap items-center gap-2">
                <b className="text-xs mr-1">Trending</b>
                {trendingTags.map((tg) => (
                  <button
                    key={tg}
                    type="button"
                    onClick={() => setSearchQuery(tg)}
                    className="text-xs font-semibold px-3 py-1 rounded-full border border-[#F28C00] text-[#8a4b00] dark:text-[#F28C00] hover:bg-[#F28C00]/10 transition-colors cursor-pointer"
                  >
                    {tg} →
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Right Aside: Announcements + News Updates */}
          <aside className="lg:col-span-4 space-y-4">
            <div className="border border-[#eee] dark:border-white/10 rounded-2xl overflow-hidden bg-white dark:bg-slate-900">
              <div className="flex items-center justify-between px-4 py-3 bg-[#FFF6E8] dark:bg-slate-800/70">
                <b className="text-sm">Announcements</b>
                <Link href="/current-affairs/monthly" className="text-xs font-bold hover:text-[#F28C00]">
                  View all
                </Link>
              </div>
              <p className="p-4 text-xs sm:text-sm text-slate-700 dark:text-slate-300">
                Latest Monthly Magazine &amp; ORBIT 360° editions are live.{' '}
                <Link href="/current-affairs/monthly" className="font-extrabold text-[#8B1A2B] dark:text-[#F28C00] hover:underline">
                  Download
                </Link>
              </p>
            </div>

            <div className="border border-[#eee] dark:border-white/10 rounded-2xl overflow-hidden bg-white dark:bg-slate-900">
              <div className="flex items-center justify-between px-4 py-3 bg-[#FFF6E8] dark:bg-slate-800/70">
                <b className="text-sm">Date-wise News Updates</b>
                <Link href="/current-affairs/daily" className="text-xs font-bold hover:text-[#F28C00]">
                  View all
                </Link>
              </div>
              <div className="divide-y divide-[#f2f2f2] dark:divide-white/10">
                {newsUpdates.map((art, idx) => (
                  <div key={idx} className="px-4 py-2.5 flex items-center justify-between gap-2">
                    <Link
                      href={`/current-affairs/daily/${art.date}/${art.category.toLowerCase()}/${art.slug}`}
                      className="flex-1 min-w-0"
                    >
                      <span className="block text-[10px] font-bold text-[#8B1A2B] dark:text-[#F28C00]">
                        {formatDisplayDate(art.date)} · {art.category}
                      </span>
                      <span className="text-xs font-medium hover:text-[#F28C00] line-clamp-2 block">
                        › {art.title}
                      </span>
                    </Link>
                    <ShareButton
                      title={art.title}
                      url={`/current-affairs/daily/${art.date}/${art.category.toLowerCase()}/${art.slug}`}
                      variant="icon"
                    />
                  </div>
                ))}
              </div>
            </div>
          </aside>
        </div>
      </section>


      {/* ── 6. Editorial Analysis + Smart Practice ── */}
      {/* <section className="py-9">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="border border-[#eee] dark:border-white/10 rounded-2xl p-5 bg-white dark:bg-slate-900">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xl font-heading font-black">Editorial analysis</h2>
              <Link href="/current-affairs/daily?topic=editorials" className="text-xs font-bold hover:text-[#F28C00]">
                All editorials →
              </Link>
            </div>
            <div className="divide-y divide-[#f2f2f2] dark:divide-white/10">
              {editorialArticles.map((art, idx) => (
                <div key={idx} className="py-3 flex items-center gap-3">
                  <div className="w-12 h-9 rounded-lg bg-[#FFF6E8] dark:bg-amber-500/15 text-[#8B1A2B] dark:text-amber-400 flex items-center justify-center shrink-0">
                    <BookOpen className="w-4 h-4" />
                  </div>
                  <Link
                    href={`/current-affairs/daily/${art.date}/${art.category.toLowerCase()}/${art.slug}`}
                    className="text-xs sm:text-sm font-semibold hover:text-[#F28C00] line-clamp-2 flex-1"
                  >
                    {art.title}
                  </Link>
                  <ShareButton
                    title={art.title}
                    url={`/current-affairs/daily/${art.date}/${art.category.toLowerCase()}/${art.slug}`}
                    variant="icon"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="bg-[#111] text-white rounded-2xl p-5 space-y-4 flex flex-col justify-between">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-xl font-heading font-black">Smart practice</h2>
                <p className="text-xs text-slate-400">Automatic Current Affairs Quiz — live questions from today&apos;s edition.</p>
              </div>
              <Link
                href="/daily-quiz"
                className="text-xs font-extrabold text-[#F28C00] hover:underline shrink-0"
              >
                Full Quiz →
              </Link>
            </div>

            {autoQuizQuestions.length > 0 ? (
              (() => {
                const currentQ = autoQuizQuestions[quizIdx % autoQuizQuestions.length];
                return (
                  <div className="bg-white/5 border border-white/10 rounded-xl p-4 space-y-3">
                    <div className="flex items-center justify-between text-[11px] font-bold text-[#F28C00]">
                      <span>AUTO CA QUIZ · Q {(quizIdx % autoQuizQuestions.length) + 1}/{autoQuizQuestions.length}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setQuizIdx((prev) => (prev + 1) % autoQuizQuestions.length);
                          setQuizPick(null);
                        }}
                        className="text-white/80 hover:text-[#F28C00] cursor-pointer"
                      >
                        Next Question →
                      </button>
                    </div>
                    <p className="text-xs sm:text-sm font-semibold leading-snug">{currentQ.question}</p>
                    <div className="grid grid-cols-1 gap-2">
                      {currentQ.options.map((opt, oIdx) => {
                        const isPicked = quizPick === oIdx;
                        const isCorrect = oIdx === currentQ.correctIndex;
                        const btnStyle =
                          quizPick === null
                            ? 'border-white/15 hover:border-[#F28C00] bg-transparent'
                            : isCorrect
                              ? 'border-emerald-500 bg-emerald-500/20 text-emerald-200'
                              : isPicked
                                ? 'border-rose-500 bg-rose-500/20 text-rose-200'
                                : 'border-white/10 opacity-60';
                        return (
                          <button
                            key={oIdx}
                            type="button"
                            onClick={() => setQuizPick(oIdx)}
                            className={`text-left text-xs font-medium px-3 py-2 rounded-lg border transition-colors cursor-pointer ${btnStyle}`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                    {quizPick !== null && currentQ.explanation && (
                      <p className="text-[11px] text-slate-300 bg-black/40 rounded-lg p-2.5">
                        {currentQ.explanation}
                      </p>
                    )}
                  </div>
                );
              })()
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {[
                  { title: 'Daily CA Quiz', tag: 'Automatic Practice', href: '/daily-quiz', accent: 'text-[#F28C00]' },
                  { title: 'UPPCS 2026 GS-1 Paper', tag: 'Live Leaderboard', href: '/blog/uppcs-prelims-2026-gs-1-paper', accent: 'text-[#F28C00]' },
                  { title: 'UPPCS 2026 CSAT Paper', tag: 'Live Leaderboard', href: '/blog/uppcs-prelims-2026-csat-paper', accent: 'text-slate-400' },
                  { title: 'All Daily Editions', tag: 'Date-wise Revision', href: '/current-affairs/daily', accent: 'text-slate-400' },
                ].map((item) => (
                  <Link
                    key={item.title}
                    href={item.href}
                    className="border border-white/15 hover:border-[#F28C00] rounded-xl p-3.5 transition-colors block"
                  >
                    <div className="text-sm font-bold flex items-center justify-between gap-1">
                      <span>{item.title}</span>
                      <Target className="w-3.5 h-3.5 text-[#F28C00] shrink-0" />
                    </div>
                    <span className={`text-xs ${item.accent}`}>{item.tag}</span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      </section> */}

      {/* ── 7. Our Current Affairs Products (#FFF6E8 / Dark) ── */}
      <section className="py-9 bg-[#FFF6E8] dark:bg-slate-900/60 border-y border-[#f0e2c8] dark:border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-5">
          <div>
            <h2 className="text-2xl sm:text-3xl font-heading font-black">Our current affairs products</h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">Daily to yearly — one place for every format.</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            {[
              { freq: 'Daily', title: 'News Today', desc: 'Daily bulletin: key news & exam terms.', href: '/current-affairs/daily' },
              { freq: 'Daily', title: 'Editorial Analysis', desc: 'Mains-oriented analysis of key editorials.', href: '/current-affairs/daily?topic=editorials' },
              { freq: 'Weekly', title: 'Weekly Focus', desc: 'One theme each week, analysed in depth.', href: '/current-affairs/weekly' },
              { freq: 'Monthly', title: 'Monthly Magazine', desc: 'Whole month consolidated PDF & reader.', href: '/current-affairs/monthly' },
              { freq: 'Yearly', title: 'ORBIT 360° Yearly', desc: 'Annual compilation for Prelims & Mains.', href: '/current-affairs/yearly' },
              { freq: 'Weekly', title: 'State Specials', desc: 'Separate Bihar, UP & Arunachal editions.', href: '/current-affairs/daily?topic=bihar' },
            ].map((prod) => (
              <div
                key={prod.title}
                className="relative bg-white dark:bg-slate-900 border border-[#eee] dark:border-white/10 rounded-2xl overflow-hidden flex flex-col justify-between"
              >
                <div className="h-20 bg-gradient-to-br from-[#F28C00]/20 to-[#8B1A2B]/15 border-b border-[#eee] dark:border-white/10 flex items-center justify-center relative">
                  <Newspaper className="w-6 h-6 text-[#8B1A2B] dark:text-[#F28C00]" />
                  <div className="absolute top-2 right-2">
                    <ShareButton title={prod.title} url={prod.href} variant="icon" />
                  </div>
                </div>
                <Link href={prod.href} className="p-3.5 flex-1 flex flex-col justify-between gap-2">
                  <div className="space-y-1">
                    <span className="text-[11px] font-bold text-[#8B1A2B] dark:text-[#F28C00]">{prod.freq}</span>
                    <h3 className="text-sm font-heading font-black">{prod.title}</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{prod.desc}</p>
                  </div>
                  <span className="text-xs font-extrabold pt-1 hover:text-[#F28C00]">Explore →</span>
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── 8. Latest Videos + Latest Downloads ── */}
      <section className="py-9">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Latest Videos (only shown when real videos exist) */}
          {videos.length > 0 && (
            <div className="lg:col-span-7 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-heading font-black">Latest videos</h2>
                <Link href="/current-affairs/videos" className="text-xs font-bold hover:text-[#F28C00]">
                  View all →
                </Link>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                {videos.map((v, i) => {
                  const vidHref = v.videoId ? `https://www.youtube.com/watch?v=${v.videoId}` : '/current-affairs/videos';
                  return (
                    <div key={i} className="space-y-2">
                      <Link
                        href={vidHref}
                        target={v.videoId ? '_blank' : undefined}
                        className="relative block aspect-video rounded-xl overflow-hidden bg-slate-900 group"
                      >
                        {v.thumbnail ? (
                          <img src={v.thumbnail} alt={v.title || 'Video'} className="w-full h-full object-cover opacity-80 group-hover:opacity-100 transition-opacity" />
                        ) : (
                          <div className="w-full h-full bg-gradient-to-br from-slate-800 to-slate-950" />
                        )}
                        <span className="absolute inset-0 flex items-center justify-center">
                          <span className="w-11 h-11 rounded-full bg-[#E0242C] flex items-center justify-center text-white shadow-lg">
                            <Play className="w-4 h-4 fill-current ml-0.5" />
                          </span>
                        </span>
                      </Link>
                      <div className="flex items-start gap-2">
                        <Link
                          href={vidHref}
                          target={v.videoId ? '_blank' : undefined}
                          className="text-xs font-bold leading-snug line-clamp-2 flex-1 hover:text-[#F28C00]"
                        >
                          {v.title}
                        </Link>
                        <ShareButton title={v.title || 'Final Attempt Video'} url="/current-affairs/videos" variant="icon" />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Latest Downloads */}
          <div className={`${videos.length > 0 ? 'lg:col-span-5' : 'lg:col-span-12'} border border-[#eee] dark:border-white/10 rounded-2xl p-5 bg-white dark:bg-slate-900`}>
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-xl font-heading font-black">Latest downloads</h2>
              <Link href="/downloads" className="text-xs font-bold hover:text-[#F28C00]">
                Archive →
              </Link>
            </div>
            <div className="divide-y divide-[#f2f2f2] dark:divide-white/10">
              {latestDownloads.map((d, idx) => (
                <div key={idx} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold text-[#8B1A2B] dark:text-[#F28C00] uppercase">{d.kind}</span>
                    <p className="text-xs font-bold truncate">{d.title}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Link
                      href={d.href}
                      className="text-[11px] font-bold border border-[#111] dark:border-white/25 rounded-lg px-2.5 py-1 hover:bg-[#111] hover:text-white transition-colors"
                    >
                      Read
                    </Link>
                    <Link
                      href={d.href}
                      className="text-[11px] font-bold bg-[#111] dark:bg-[#F28C00] text-white dark:text-[#111] rounded-lg px-2.5 py-1"
                    >
                      PDF
                    </Link>
                    <ShareButton title={d.title} url={d.href} variant="icon" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="pb-6">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <Link href="/current-affairs/feedback" className="flex items-center justify-between gap-4 rounded-2xl border border-[#eee] dark:border-white/10 bg-white dark:bg-slate-900 p-5 hover:border-[#F28C00] transition-colors">
            <span>
              <span className="block text-base font-heading font-black">{locale === 'hi' ? 'करेंट अफेयर्स पर अपनी राय दें' : 'Tell us what you think of our current affairs'}</span>
              <span className="block text-sm text-slate-600 dark:text-slate-400 mt-0.5">{locale === 'hi' ? 'दो मिनट का फ़ॉर्म, बिना लॉगिन के' : 'A two-minute form, without a login'}</span>
            </span>
            <ArrowRight className="w-5 h-5 shrink-0 text-[#8B1A2B] dark:text-[#F28C00]" />
          </Link>
        </div>
      </section>

      {/* ── 9. Bottom Maroon WhatsApp CTA Banner ── */}
      <section className="pb-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="rounded-2xl bg-[#8B1A2B] text-white p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-lg">
            <div>
              <h3 className="text-xl font-heading font-black">Get News Today on WhatsApp every morning</h3>
              <p className="text-xs sm:text-sm text-[#f3d6db] mt-1">
                One PDF, 7 am, in Hindi or English.
              </p>
            </div>
            <a
              href="https://wa.me/919709992093?text=Hi%20Final%20Attempt%2C%20I%20want%20to%20subscribe%20to%20Daily%20Current%20Affairs%20PDF"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 bg-[#F28C00] hover:bg-amber-400 text-[#111] font-black text-xs sm:text-sm px-5 py-3 rounded-xl shrink-0 self-start sm:self-center transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Subscribe Free</span>
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}

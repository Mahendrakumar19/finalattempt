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

function formatDisplayDateHindi(dateStr: string): string {
  const d = new Date(dateStr + 'T00:00:00');
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('hi-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

interface YoutubeVideo {
  id?: string;
  videoId?: string;
  title?: string;
  thumbnail?: string;
  publishedAt?: string;
}

const catHindiLabel: Record<string, string> = {
  NATIONAL: 'राष्ट्रीय घटनाक्रम',
  INTERNATIONAL: 'अंतर्राष्ट्रीय संबंध',
  BIHAR: 'बिहार विशेष',
  ARUNACHAL: 'अरुणाचल विशेष',
  EDITORIAL: 'संपादकीय विश्लेषण',
  EDITORIALS: 'संपादकीय विश्लेषण',
  MAINS: 'मुख्य परीक्षा',
};

export default function CurrentAffairsHindiLanding() {
  const { locale, setLocale } = useLocale();
  const [editions, setEditions] = useState<DynamicCurrentAffairEdition[]>([]);
  const [compilations, setCompilations] = useState<CurrentAffairCompilation[]>([]);
  const [videos, setVideos] = useState<YoutubeVideo[]>([]);
  const [autoQuizQuestions, setAutoQuizQuestions] = useState<AutoQuizQuestion[]>([]);
  const [quizIdx, setQuizIdx] = useState<number>(0);
  const [quizPick, setQuizPick] = useState<number | null>(null);
  type TopicKey = 'all' | 'editorials' | 'national' | 'international' | 'bihar' | 'arunachal';
  const [activeTopic, setActiveTopic] = useState<TopicKey>('all');
  const [activeSubjectKey, setActiveSubjectKey] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [openMenu, setOpenMenu] = useState<number | null>(null);
  const [hlOffset, setHlOffset] = useState<number>(0);

  useEffect(() => {
    if (locale !== 'hi') {
      setLocale('hi', true);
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
      setVideos((vidRes?.videos as YoutubeVideo[]) || []);

      const quizSource = todayQuiz && Array.isArray(todayQuiz.questions) && todayQuiz.questions.length > 0
        ? todayQuiz
        : (Array.isArray(prevQuizzes) ? prevQuizzes.find((q) => Array.isArray(q?.questions) && q.questions.length > 0) : null);

      if (quizSource && Array.isArray(quizSource.questions)) {
        const mapped: AutoQuizQuestion[] = quizSource.questions
          .slice(0, 5)
          .map((q: { id?: string; question?: string; title?: string; options?: string[]; correctAnswer?: number; correctIndex?: number; answer?: number; explanation?: string }, i: number) => ({
            id: q.id || `aq-hi-${i}`,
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
    editions
      .filter((e) => (e.publish_target || 'both') !== 'english')
      .forEach((ed) => {
        if (ed.publishDate) datesSet.add(ed.publishDate);
      });
    return Array.from(datesSet).sort((a, b) => b.localeCompare(a));
  }, [editions]);

  const latestDailyHref = useMemo(() => {
    const latest = [...editions]
      .filter((e) => (e.publish_target || 'both') !== 'english')
      .sort((a, b) => (b.publishDate || '').localeCompare(a.publishDate || ''))[0];
    if (!latest?.publishDate) return '/current-affairs/daily?lang=hi';
    return `/current-affairs/daily?date=${latest.publishDate}&lang=hi`;
  }, [editions]);

  const allArticles = useMemo(() => {
    const all: Array<{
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
          if (target === 'english') return;
          if (art.language === 'en' && target !== 'both' && target !== 'hindi') return;

          const titleHi = (art.title_hi || '').trim() || (art.title || '').trim();
          if (!titleHi) return;

          const summaryHi = (art.summary_hi || '').trim() || (art.summary || '').trim();
          const rawImg = art.media?.[0]?.url || (art as { imageUrl?: string }).imageUrl || '';
          all.push({
            title: titleHi,
            summary: summaryHi,
            date: ed.publishDate || '',
            category: (art.category || 'NATIONAL').toUpperCase(),
            slug: art.slug || '',
            tags: art.tags || [],
            subjects: art.subjects || [],
            imageUrl: resolveMediaUrl(rawImg),
          });
        });
      });

    return all;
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
    return filteredArticles.slice(safeOffset, safeOffset + 4);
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
    return (eds.length > 0 ? eds : allArticles).slice(0, 4);
  }, [allArticles]);

  const subjectGroups = useMemo(() => {
    const SUBJECT_CATALOG: Array<{ key: string; title: string; topicSlug: string; keywords: string[] }> = [
      { key: 'polity', title: 'राजव्यवस्था एवं शासन', topicSlug: 'polity', keywords: ['polity', 'governance', 'constitution', 'parliament', 'राजव्यवस्था', 'शासन', 'संविधान', 'संसद', 'चुनाव'] },
      { key: 'economy', title: 'अर्थव्यवस्था', topicSlug: 'economy', keywords: ['economy', 'economic', 'finance', 'rbi', 'budget', 'अर्थव्यवस्था', 'आर्थिक', 'बजट', 'वित्त', 'बैंक'] },
      { key: 'ir', title: 'अंतर्राष्ट्रीय संबंध', topicSlug: 'international', keywords: ['international', 'diplomacy', 'summit', 'अंतर्राष्ट्रीय', 'कूटनीति', 'शिखर', 'विदेश'] },
      { key: 'environment', title: 'पर्यावरण एवं पारिस्थितिकी', topicSlug: 'environment', keywords: ['environment', 'ecology', 'climate', 'पर्यावरण', 'पारिस्थितिकी', 'जलवायु', 'वन'] },
      { key: 'science', title: 'विज्ञान एवं प्रौद्योगिकी', topicSlug: 'science', keywords: ['science', 'tech', 'space', 'isro', 'विज्ञान', 'प्रौद्योगिकी', 'अंतरिक्ष', 'एआई'] },
      { key: 'security', title: 'सुरक्षा एवं रक्षा', topicSlug: 'security', keywords: ['security', 'defence', 'defense', 'military', 'सुरक्षा', 'रक्षा', 'सैन्य'] },
      { key: 'geography', title: 'भूगोल', topicSlug: 'geography', keywords: ['geography', 'river', 'monsoon', 'भूगोल', 'नदी', 'मानसून'] },
      { key: 'culture', title: 'कला, संस्कृति एवं इतिहास', topicSlug: 'history', keywords: ['art', 'culture', 'history', 'heritage', 'कला', 'संस्कृति', 'इतिहास', 'विरासत'] },
      { key: 'bihar', title: 'बिहार विशेष', topicSlug: 'bihar', keywords: ['bihar', 'patna', 'bpsc', 'बिहार', 'पटना'] },
      { key: 'up', title: 'उत्तर प्रदेश विशेष', topicSlug: 'uttar-pradesh', keywords: ['uttar pradesh', 'uppcs', 'उत्तर प्रदेश', 'लखनऊ'] },
      { key: 'arunachal', title: 'अरुणाचल विशेष', topicSlug: 'arunachal', keywords: ['arunachal', 'itanagar', 'appsc', 'अरुणाचल'] },
      { key: 'social', title: 'सामाजिक मुद्दे', topicSlug: 'social', keywords: ['social', 'education', 'health', 'women', 'सामाजिक', 'शिक्षा', 'स्वास्थ्य', 'महिला', 'योजना'] },
    ];

    const buckets = new Map<string, { title: string; topicSlug: string; items: typeof filteredArticles }>();
    SUBJECT_CATALOG.forEach((s) => {
      buckets.set(s.title, { title: s.title, topicSlug: s.topicSlug, items: [] });
    });

    filteredArticles.forEach((art) => {
      const catLower = art.category.toLowerCase();
      const haystack = `${art.title} ${art.tags.join(' ')} ${art.subjects.join(' ')} ${catLower}`.toLowerCase();
      let matched = false;

      art.subjects.forEach((subName) => {
        const subTrim = subName.trim();
        if (!subTrim) return;
        const catalogHit = SUBJECT_CATALOG.find(
          (s) => s.title.toLowerCase() === subTrim.toLowerCase() || s.keywords.some((kw) => subTrim.toLowerCase().includes(kw.trim()))
        );
        if (catalogHit) {
          const b = buckets.get(catalogHit.title)!;
          if (!b.items.includes(art)) b.items.push(art);
          matched = true;
        } else {
          if (!buckets.has(subTrim)) {
            buckets.set(subTrim, { title: subTrim, topicSlug: subTrim.toLowerCase().replace(/\s+/g, '-'), items: [] });
          }
          const b = buckets.get(subTrim)!;
          if (!b.items.includes(art)) b.items.push(art);
          matched = true;
        }
      });

      if (!matched) {
        SUBJECT_CATALOG.forEach((s) => {
          if (s.keywords.some((kw) => haystack.includes(kw))) {
            const b = buckets.get(s.title)!;
            if (!b.items.includes(art)) b.items.push(art);
            matched = true;
          }
        });
      }

      if (!matched) {
        if (catLower === 'international') {
          buckets.get('अंतर्राष्ट्रीय संबंध')!.items.push(art);
        } else if (catLower === 'bihar') {
          buckets.get('बिहार विशेष')!.items.push(art);
        } else if (catLower === 'arunachal') {
          buckets.get('अरुणाचल विशेष')!.items.push(art);
        } else {
          buckets.get('राजव्यवस्था एवं शासन')!.items.push(art);
        }
      }
    });

    return Array.from(buckets.values());
  }, [filteredArticles]);

  const trendingTags = useMemo(() => {
    const set = new Set<string>();
    allArticles.forEach((a) => a.tags.forEach((tg) => tg.trim() && set.add(tg.trim())));
    return Array.from(set).slice(0, 5);
  }, [allArticles]);

  const latestDownloads = useMemo(() => {
    if (compilations.length > 0) {
      return compilations.slice(0, 5).map((c) => ({
        title: c.title || c.periodKey || 'करेंट अफेयर्स संकलन',
        kind: (c.type || 'PDF').toUpperCase(),
        href: c.type === 'MONTHLY' ? '/current-affairs/monthly?lang=hi' : c.type === 'WEEKLY' ? '/current-affairs/weekly?lang=hi' : '/current-affairs/yearly?lang=hi',
      }));
    }
    return editions.slice(0, 5).map((ed) => ({
      title: `न्यूज़ टुडे — ${formatDisplayDateHindi(ed.publishDate)}`,
      kind: 'दैनिक',
      href: `/current-affairs/daily?date=${ed.publishDate}&lang=hi`,
    }));
  }, [compilations, editions]);

  const orbitMenus = [
    {
      title: 'करेंट अफेयर्स',
      cap: 'न्यूज़ टुडे, संपादकीय',
      live: true,
      cols: [
        { h: 'दैनिक', items: [{ t: 'न्यूज़ टुडे', href: latestDailyHref }, { t: 'संपादकीय विश्लेषण', href: '/current-affairs/daily?topic=editorials&lang=hi' }] },
        { h: 'विषय-वार', items: [{ t: 'राष्ट्रीय घटनाक्रम', href: '/current-affairs/daily?topic=national&lang=hi' }, { t: 'अंतर्राष्ट्रीय संबंध', href: '/current-affairs/daily?topic=international&lang=hi' }] },
      ],
    },
    {
      title: 'स्मार्ट अभ्यास',
      cap: 'क्विज़ और मॉक पेपर',
      cols: [
        { h: 'अभ्यास', items: [{ t: 'दैनिक क्विज़', href: '/daily-quiz' }, { t: 'UPPCS 2026 GS-1 पेपर', href: '/blog/uppcs-prelims-2026-gs-1-paper' }, { t: 'UPPCS 2026 CSAT पेपर', href: '/blog/uppcs-prelims-2026-csat-paper' }, { t: 'PYQ प्रश्न बैंक', href: '/pyq' }] },
      ],
    },
    {
      title: 'वीडियो',
      cap: 'डेली न्यूज़ वीडियो',
      cols: [
        { h: 'YouTube व एक्सप्लेनर', items: [{ t: 'सभी करेंट अफेयर्स वीडियो', href: '/current-affairs/videos' }] },
      ],
    },
    {
      title: 'डाउनलोड व संग्रह',
      cap: 'दैनिक और मासिक PDF',
      cols: [
        { h: 'संस्करण', items: [{ t: 'वीकली फ़ोकस', href: '/current-affairs/weekly?lang=hi' }, { t: 'मासिक पत्रिका', href: '/current-affairs/monthly?lang=hi' }, { t: 'ORBIT 360° वार्षिक', href: '/current-affairs/yearly?lang=hi' }, { t: 'सभी डाउनलोड', href: '/downloads' }] },
      ],
    },
    {
      title: 'राज्य विशेष',
      cap: 'बिहार, UP, अरुणाचल',
      cols: [
        { h: 'राज्य संस्करण', items: [{ t: 'बिहार विशेष', href: '/current-affairs/daily?topic=bihar&lang=hi' }, { t: 'अरुणाचल विशेष', href: '/current-affairs/daily?topic=arunachal&lang=hi' }] },
      ],
    },
  ];

  const todayStrHi = new Date().toLocaleDateString('hi-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  const monthLabelHi = publishedDatesList[0]
    ? new Date(publishedDatesList[0] + 'T00:00:00').toLocaleDateString('hi-IN', { month: 'long', year: 'numeric' })
    : new Date().toLocaleDateString('hi-IN', { month: 'long', year: 'numeric' });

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
              <div className="flex items-center gap-2.5 pr-3 border-r border-white/15">
                <Image
                  src="/fa-logo-mark.png"
                  alt="Final Attempt"
                  width={34}
                  height={34}
                  className="w-8 h-8 rounded-full object-cover bg-white p-0.5 shrink-0"
                />
                <div className="leading-tight">
                  <span className="block text-sm font-black tracking-wide text-[#F28C00]">ORBIT 360°</span>
                  <span className="block text-[10px] text-slate-300">हिंदी करेंट अफेयर्स</span>
                </div>
              </div>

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
                  placeholder="विषय, योजनाएँ, स्थान खोजें..."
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

              <div className="inline-flex items-center rounded-xl border border-white/15 bg-white/5 p-0.5 shrink-0" role="group" aria-label="भाषा">
                <Link
                  href="/current-affairs"
                  onClick={() => setLocale('en', true)}
                  className="px-3 py-1 rounded-lg text-white hover:text-[#F28C00] text-xs font-bold transition-colors"
                >
                  English
                </Link>
                <button
                  type="button"
                  onClick={() => setLocale('hi', true)}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[#F28C00] text-[#111] text-xs font-extrabold cursor-pointer"
                >
                  <Globe className="w-3 h-3" />
                  <span>हिंदी</span>
                </button>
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
                बंद करें ✕
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ── 2. Quick-Action 4-Card Strip ── */}
      <section className="bg-[#FFF6E8] dark:bg-slate-900/70 border-b border-[#f0e2c8] dark:border-white/10 py-6">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-4">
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
                    आज · {publishedDatesList[0] ? formatDisplayDateHindi(publishedDatesList[0]) : todayStrHi}
                  </span>
                  {filteredArticles.length > 0 && (
                    <span className="bg-[#E0242C] text-white rounded-md px-2 py-0.5 text-[10px] font-black">
                      {filteredArticles.length} नई
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-3.5">
                  <div className="w-14 h-14 shrink-0 rounded-2xl bg-[#111] text-[#F28C00] flex items-center justify-center">
                    <Newspaper className="w-7 h-7" />
                  </div>
                  <div>
                    <h1 className="text-2xl font-heading font-black leading-tight">न्यूज़ टुडे</h1>
                    <p className="text-xs font-medium text-[#111]/85">
                      आज की महत्वपूर्ण ख़बरें, व्याख्या सहित — प्रतिदिन अपडेट।
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Link
                    href={latestDailyHref}
                    className="inline-flex items-center gap-1.5 bg-[#111] hover:bg-slate-800 text-white rounded-xl px-3.5 py-2 text-xs font-extrabold transition-colors"
                  >
                    <span>आज की ख़बरें पढ़ें</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                  <ShareButton
                    title="न्यूज़ टुडे (हिंदी) — दैनिक करेंट अफेयर्स | Final Attempt"
                    text="Final Attempt पर आज के UPSC, BPSC व UPPCS करेंट अफेयर्स पढ़ें:"
                    url={latestDailyHref}
                    variant="compact"
                  />
                </div>
              </div>

              <div className="mt-4 -mx-5 bg-[#111]/90 text-white px-4 py-2 text-[11px] font-semibold flex items-center gap-5 overflow-x-auto whitespace-nowrap">
                {filteredArticles.slice(0, 6).map((a, idx) => (
                  <Link
                    key={idx}
                    href={`/current-affairs/daily/${a.date}/${a.category.toLowerCase()}/${a.slug}?lang=hi`}
                    className="hover:text-[#F28C00] transition-colors"
                  >
                    ● {a.title}
                  </Link>
                ))}
              </div>
            </div>

            <Link
              href="/current-affairs/daily?topic=editorials&lang=hi"
              className="lg:col-span-2 bg-white dark:bg-slate-900 border border-[#eadfcd] dark:border-white/10 hover:border-[#F28C00] rounded-2xl p-4 flex flex-col justify-between gap-2 transition-all hover:-translate-y-0.5 shadow-xs"
            >
              <div className="space-y-1.5">
                <div className="w-10 h-10 rounded-xl bg-[#FFE8EC] dark:bg-rose-500/15 text-[#8B1A2B] dark:text-rose-400 flex items-center justify-center">
                  <BookOpen className="w-5 h-5" />
                </div>
                <div className="text-[11px] font-extrabold text-[#8B1A2B] dark:text-rose-400">दैनिक</div>
                <h2 className="text-base font-heading font-black">संपादकीय विश्लेषण</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">मेन्स के लिए आज के प्रमुख संपादकीय।</p>
              </div>
              <span className="text-xs font-extrabold pt-2">पढ़ें →</span>
            </Link>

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
                <div className="text-[11px] font-extrabold text-[#F28C00]">दैनिक · 10 प्रश्न</div>
                <h2 className="text-base font-heading font-black">डेली क्विज़</h2>
                <p className="text-xs text-slate-300">आज की ख़बरों पर 10 प्रश्न।</p>
              </div>
              <span className="text-xs font-extrabold text-[#F28C00] pt-2">क्विज़ शुरू करें →</span>
            </Link>

            <Link
              href="/current-affairs/monthly?lang=hi"
              className="lg:col-span-2 bg-white dark:bg-slate-900 border border-[#eadfcd] dark:border-white/10 hover:border-[#F28C00] rounded-2xl p-4 flex flex-col justify-between gap-2 transition-all hover:-translate-y-0.5 shadow-xs"
            >
              <div className="space-y-1.5">
                <div className="w-10 h-10 rounded-xl bg-[#FFF0D9] dark:bg-amber-500/15 text-[#B45F00] dark:text-amber-400 flex items-center justify-center">
                  <Download className="w-5 h-5" />
                </div>
                <div className="text-[11px] font-extrabold text-[#8B1A2B] dark:text-amber-400">मासिक</div>
                <h2 className="text-base font-heading font-black">मासिक पत्रिका</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">संकलित PDF एवं ORBIT 360°।</p>
              </div>
              <span className="text-xs font-extrabold pt-2">खोलें →</span>
            </Link>
          </div>
        </div>
      </section>

      {/* ── 3. Filter Pills + Date Strip ── */}
      <section className="border-b border-[#eee] dark:border-white/10 py-3.5">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { key: 'all', label: 'सभी विषय' },
                { key: 'editorials', label: 'संपादकीय' },
                { key: 'national', label: 'राष्ट्रीय' },
                { key: 'international', label: 'अंतर्राष्ट्रीय' },
                { key: 'bihar', label: 'बिहार विशेष' },
                { key: 'arunachal', label: 'अरुणाचल' },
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
                <b className="text-[#111] dark:text-white block">तारीख़ से न्यूज़ टुडे</b>
                <span>{monthLabelHi}</span>
              </div>
              {publishedDatesList.slice(0, 7).map((dt) => {
                const dObj = new Date(dt + 'T00:00:00');
                const wk = isNaN(dObj.getTime()) ? '' : dObj.toLocaleDateString('hi-IN', { weekday: 'short' });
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
              <Link href="/current-affairs/daily?lang=hi" className="text-xs font-extrabold hover:text-[#F28C00] ml-1.5">
                संग्रह →
              </Link>
            </div>
          )}
        </div>
      </section>

      {/* ── 4. Highlights + Trending + Right Aside ── */}
      <section className="py-7">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-2xl sm:text-3xl font-heading font-black tracking-tight">मुख्य ख़बरें</h2>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="पिछला"
                  onClick={() => setHlOffset((prev) => Math.max(0, prev - 4))}
                  className="w-9 h-9 rounded-xl bg-[#111] dark:bg-slate-800 text-white flex items-center justify-center cursor-pointer hover:bg-[#F28C00] hover:text-[#111] transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label="अगला"
                  onClick={() => setHlOffset((prev) => (prev + 4 < filteredArticles.length ? prev + 4 : 0))}
                  className="w-9 h-9 rounded-xl bg-[#111] dark:bg-slate-800 text-white flex items-center justify-center cursor-pointer hover:bg-[#F28C00] hover:text-[#111] transition-colors"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {highlights.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                {highlights.map((art, i) => (
                  <div
                    key={i}
                    className={`relative rounded-2xl overflow-hidden min-h-[265px] flex flex-col justify-between bg-gradient-to-br ${highlightGradients[i % highlightGradients.length]} text-white shadow-md hover:shadow-2xl hover:-translate-y-1.5 transition-all duration-300 border border-white/10 group`}
                  >
                    {art.imageUrl ? (
                      <img
                        src={art.imageUrl}
                        alt={art.title}
                        className="absolute inset-0 w-full h-full object-cover opacity-55 group-hover:scale-105 transition-transform duration-500"
                      />
                    ) : (
                      <div
                        aria-hidden="true"
                        className="absolute inset-0 opacity-25 bg-[radial-gradient(#F28C00_1px,transparent_1px)] [background-size:14px_14px]"
                      />
                    )}
                    <div className="p-3 flex items-center justify-between gap-2 relative z-10">
                      <ShareButton
                        title={art.title}
                        url={`/current-affairs/daily/${art.date}/${art.category.toLowerCase()}/${art.slug}?lang=hi`}
                        variant="icon"
                      />
                      <div className="flex items-center gap-1.5">
                        <span className="bg-[#F28C00] text-[#111] rounded-full px-2 py-0.5 text-[9px] font-black uppercase">
                          {art.imageUrl ? 'Photo' : '3D'}
                        </span>
                        <span className="bg-black/65 rounded-full px-2.5 py-0.5 text-[11px] font-semibold">
                          {formatDisplayDateHindi(art.date)}
                        </span>
                      </div>
                    </div>

                    <Link
                      href={`/current-affairs/daily/${art.date}/${art.category.toLowerCase()}/${art.slug}?lang=hi`}
                      className="relative z-10 p-4 pt-10 bg-gradient-to-t from-black/95 via-black/65 to-transparent flex flex-col gap-1.5"
                    >
                      <span className="text-[11px] font-extrabold text-[#F28C00]">
                        {catHindiLabel[art.category] || art.category}
                      </span>
                      <h3 className="text-sm font-heading font-bold leading-snug line-clamp-3 group-hover:text-[#F28C00] transition-colors">
                        {art.title}
                      </h3>
                      <span className="text-xs font-extrabold pt-1">लेख पढ़ें →</span>
                    </Link>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-10 text-center border border-slate-200 dark:border-white/10 rounded-2xl text-xs text-slate-500">
                कोई लेख उपलब्ध नहीं है। कृपया फ़िल्टर बदलें।
              </div>
            )}

            {trendingTags.length > 0 && (
              <div className="border border-[#eee] dark:border-white/10 rounded-2xl px-4 py-3 flex flex-wrap items-center gap-2">
                <b className="text-xs mr-1">ट्रेंडिंग</b>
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

          <aside className="lg:col-span-4 space-y-4">
            <div className="border border-[#eee] dark:border-white/10 rounded-2xl overflow-hidden bg-white dark:bg-slate-900">
              <div className="flex items-center justify-between px-4 py-3 bg-[#FFF6E8] dark:bg-slate-800/70">
                <b className="text-sm">घोषणाएँ</b>
                <Link href="/current-affairs/monthly?lang=hi" className="text-xs font-bold hover:text-[#F28C00]">
                  सभी देखें
                </Link>
              </div>
              <p className="p-4 text-xs sm:text-sm text-slate-700 dark:text-slate-300">
                नवीनतम मासिक पत्रिका व ORBIT 360° अंक लाइव हैं।{' '}
                <Link href="/current-affairs/monthly?lang=hi" className="font-extrabold text-[#8B1A2B] dark:text-[#F28C00] hover:underline">
                  डाउनलोड
                </Link>
              </p>
            </div>

            <div className="border border-[#eee] dark:border-white/10 rounded-2xl overflow-hidden bg-white dark:bg-slate-900">
              <div className="flex items-center justify-between px-4 py-3 bg-[#FFF6E8] dark:bg-slate-800/70">
                <b className="text-sm">न्यूज़ अपडेट</b>
                <Link href="/current-affairs/daily?lang=hi" className="text-xs font-bold hover:text-[#F28C00]">
                  सभी देखें
                </Link>
              </div>
              <div className="divide-y divide-[#f2f2f2] dark:divide-white/10">
                {newsUpdates.map((art, idx) => (
                  <div key={idx} className="px-4 py-2.5 flex items-center justify-between gap-2">
                    <Link
                      href={`/current-affairs/daily/${art.date}/${art.category.toLowerCase()}/${art.slug}?lang=hi`}
                      className="text-xs font-medium hover:text-[#F28C00] line-clamp-2 flex-1"
                    >
                      › {art.title}
                    </Link>
                    <ShareButton
                      title={art.title}
                      url={`/current-affairs/daily/${art.date}/${art.category.toLowerCase()}/${art.slug}?lang=hi`}
                      variant="icon"
                    />
                  </div>
                ))}
              </div>
            </div>
          </aside>
        </div>
      </section>

      {/* ── 5. Subject-wise Articles (4-Column Grid) ── */}
      <section className="py-9 bg-[#FAFAF8] dark:bg-slate-900/40 border-y border-[#eee] dark:border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <h2 className="text-2xl sm:text-3xl font-heading font-black">विषय-वार लेख</h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                हर विषय को अलग-अलग सेक्शन में व्यवस्थित किया गया है ताकि विद्यार्थी विषय-वार दोहराव कर सकें।
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setActiveSubjectKey('ALL')}
                className={`px-3 py-1 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
                  activeSubjectKey === 'ALL'
                    ? 'bg-[#111] text-white border-[#111] dark:bg-[#F28C00] dark:text-[#111] dark:border-[#F28C00]'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-white/15 hover:border-[#F28C00]'
                }`}
              >
                सभी विषय
              </button>
              {subjectGroups.slice(0, 6).map((g) => (
                <button
                  key={g.title}
                  type="button"
                  onClick={() => setActiveSubjectKey(activeSubjectKey === g.title ? 'ALL' : g.title)}
                  className={`px-3 py-1 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
                    activeSubjectKey === g.title
                      ? 'bg-[#111] text-white border-[#111] dark:bg-[#F28C00] dark:text-[#111] dark:border-[#F28C00]'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-white/15 hover:border-[#F28C00]'
                  }`}
                >
                  {g.title}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {subjectGroups
              .filter((g) => activeSubjectKey === 'ALL' || g.title === activeSubjectKey)
              .map((group) => (
              <div
                key={group.title}
                className="bg-white dark:bg-slate-900 border border-[#e6e6e6] dark:border-white/10 rounded-2xl overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <div className="px-4 py-3 border-b border-[#f0f0f0] dark:border-white/10 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-10 h-8 rounded-lg bg-[#FFF6E8] dark:bg-amber-500/15 text-[#8B1A2B] dark:text-amber-400 flex items-center justify-center shrink-0">
                        <Newspaper className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-heading font-black truncate">{group.title}</h3>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">{group.items.length} लेख</span>
                      </div>
                    </div>
                    <ShareButton
                      title={`${group.title} | Final Attempt`}
                      url={`/current-affairs/daily?topic=${group.topicSlug}&lang=hi`}
                      variant="icon"
                    />
                  </div>

                  <div className="px-4 py-3 space-y-2.5">
                    {group.items.length > 0 ? (
                      group.items.slice(0, 3).map((art, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <Link
                            href={`/current-affairs/daily/${art.date}/${art.category.toLowerCase()}/${art.slug}?lang=hi`}
                            className="flex-1 min-w-0 pl-3 py-1 border-l-2 border-[#F28C00] text-xs font-medium leading-snug hover:text-[#F28C00] line-clamp-2"
                          >
                            {art.title}
                          </Link>
                          <ShareButton
                            title={art.title}
                            url={`/current-affairs/daily/${art.date}/${art.category.toLowerCase()}/${art.slug}?lang=hi`}
                            variant="icon"
                          />
                        </div>
                      ))
                    ) : (
                      <p className="text-xs text-slate-400 dark:text-slate-500 py-2">
                        इस फ़िल्टर में अभी कोई लेख नहीं है।
                      </p>
                    )}
                  </div>
                </div>

                <div className="p-3.5 pt-1">
                  <Link
                    href={`/current-affairs/daily?topic=${group.topicSlug}&lang=hi`}
                    className="block w-full text-center py-2 rounded-xl border border-[#111] dark:border-white/25 hover:bg-[#111] hover:text-white dark:hover:bg-[#F28C00] dark:hover:text-[#111] text-xs font-bold transition-colors"
                  >
                    सभी लेख देखें →
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── 6. Editorial Analysis + Smart Practice ── */}
      <section className="py-9">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="border border-[#eee] dark:border-white/10 rounded-2xl p-5 bg-white dark:bg-slate-900">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xl font-heading font-black">संपादकीय विश्लेषण</h2>
              <Link href="/current-affairs/daily?topic=editorials&lang=hi" className="text-xs font-bold hover:text-[#F28C00]">
                सभी संपादकीय →
              </Link>
            </div>
            <div className="divide-y divide-[#f2f2f2] dark:divide-white/10">
              {editorialArticles.map((art, idx) => (
                <div key={idx} className="py-3 flex items-center gap-3">
                  <div className="w-12 h-9 rounded-lg bg-[#FFF6E8] dark:bg-amber-500/15 text-[#8B1A2B] dark:text-amber-400 flex items-center justify-center shrink-0">
                    <BookOpen className="w-4 h-4" />
                  </div>
                  <Link
                    href={`/current-affairs/daily/${art.date}/${art.category.toLowerCase()}/${art.slug}?lang=hi`}
                    className="text-xs sm:text-sm font-semibold hover:text-[#F28C00] line-clamp-2 flex-1"
                  >
                    {art.title}
                  </Link>
                  <ShareButton
                    title={art.title}
                    url={`/current-affairs/daily/${art.date}/${art.category.toLowerCase()}/${art.slug}?lang=hi`}
                    variant="icon"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="bg-[#111] text-white rounded-2xl p-5 space-y-4 flex flex-col justify-between">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-xl font-heading font-black">स्मार्ट अभ्यास</h2>
                <p className="text-xs text-slate-400">ऑटोमैटिक करंट अफेयर्स क्विज़ — आज के संस्करण से लाइव प्रश्न।</p>
              </div>
              <Link
                href="/daily-quiz"
                className="text-xs font-extrabold text-[#F28C00] hover:underline shrink-0"
              >
                पूरा क्विज़ →
              </Link>
            </div>

            {autoQuizQuestions.length > 0 ? (
              (() => {
                const currentQ = autoQuizQuestions[quizIdx % autoQuizQuestions.length];
                return (
                  <div className="bg-white/5 border border-white/10 rounded-xl p-4 space-y-3">
                    <div className="flex items-center justify-between text-[11px] font-bold text-[#F28C00]">
                      <span>AUTO CA QUIZ · प्रश्न {(quizIdx % autoQuizQuestions.length) + 1}/{autoQuizQuestions.length}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setQuizIdx((prev) => (prev + 1) % autoQuizQuestions.length);
                          setQuizPick(null);
                        }}
                        className="text-white/80 hover:text-[#F28C00] cursor-pointer"
                      >
                        अगला प्रश्न →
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
                  { title: 'डेली CA क्विज़', tag: 'ऑटोमैटिक अभ्यास', href: '/daily-quiz', accent: 'text-[#F28C00]' },
                  { title: 'UPPCS 2026 GS-1 पेपर', tag: 'लाइव रैंकिंग', href: '/blog/uppcs-prelims-2026-gs-1-paper', accent: 'text-[#F28C00]' },
                  { title: 'UPPCS 2026 CSAT पेपर', tag: 'लाइव रैंकिंग', href: '/blog/uppcs-prelims-2026-csat-paper', accent: 'text-slate-400' },
                  { title: 'सभी दैनिक संस्करण', tag: 'तिथि-वार दोहराव', href: '/current-affairs/daily?lang=hi', accent: 'text-slate-400' },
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
      </section>

      {/* ── 7. Our Current Affairs Products ── */}
      <section className="py-9 bg-[#FFF6E8] dark:bg-slate-900/60 border-y border-[#f0e2c8] dark:border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-5">
          <div>
            <h2 className="text-2xl sm:text-3xl font-heading font-black">हमारे करंट अफेयर्स उत्पाद</h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">दैनिक से वार्षिक तक — हर फ़ॉर्मैट एक जगह।</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            {[
              { freq: 'दैनिक', title: 'न्यूज़ टुडे', desc: 'दैनिक बुलेटिन: दिन की मुख्य ख़बरें।', href: '/current-affairs/daily?lang=hi' },
              { freq: 'दैनिक', title: 'संपादकीय विश्लेषण', desc: 'मुख्य संपादकीयों का मेन्स विश्लेषण।', href: '/current-affairs/daily?topic=editorials&lang=hi' },
              { freq: 'साप्ताहिक', title: 'वीकली फ़ोकस', desc: 'हर सप्ताह एक विषय का गहन विश्लेषण।', href: '/current-affairs/weekly?lang=hi' },
              { freq: 'मासिक', title: 'मासिक पत्रिका', desc: 'पूरे महीने का संकलन व PDF।', href: '/current-affairs/monthly?lang=hi' },
              { freq: 'वार्षिक', title: 'ORBIT 360° वार्षिक', desc: 'प्रीलिम्स व मेन्स के लिए वार्षिक संकलन।', href: '/current-affairs/yearly?lang=hi' },
              { freq: 'साप्ताहिक', title: 'राज्य विशेष', desc: 'बिहार व अरुणाचल विशेष संस्करण।', href: '/current-affairs/daily?topic=bihar&lang=hi' },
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
                  <span className="text-xs font-extrabold pt-1 hover:text-[#F28C00]">देखें →</span>
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── 8. Latest Videos + Latest Downloads ── */}
      <section className="py-9">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {videos.length > 0 && (
            <div className="lg:col-span-7 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-heading font-black">नए वीडियो</h2>
                <Link href="/current-affairs/videos" className="text-xs font-bold hover:text-[#F28C00]">
                  सभी देखें →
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

          <div className={`${videos.length > 0 ? 'lg:col-span-5' : 'lg:col-span-12'} border border-[#eee] dark:border-white/10 rounded-2xl p-5 bg-white dark:bg-slate-900`}>
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-xl font-heading font-black">नए डाउनलोड</h2>
              <Link href="/downloads" className="text-xs font-bold hover:text-[#F28C00]">
                संग्रह →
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
                      पढ़ें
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

      {/* ── 9. Bottom Maroon WhatsApp CTA Banner ── */}
      <section className="pb-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="rounded-2xl bg-[#8B1A2B] text-white p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-lg">
            <div>
              <h3 className="text-xl font-heading font-black">हर सुबह WhatsApp पर न्यूज़ टुडे पाएँ</h3>
              <p className="text-xs sm:text-sm text-[#f3d6db] mt-1">
                एक PDF, सुबह 7 बजे, हिंदी या अंग्रेज़ी में।
              </p>
            </div>
            <a
              href="https://wa.me/919709992093?text=Hi%20Final%20Attempt%2C%20I%20want%20to%20subscribe%20to%20Daily%20Current%20Affairs%20PDF"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 bg-[#F28C00] hover:bg-amber-400 text-[#111] font-black text-xs sm:text-sm px-5 py-3 rounded-xl shrink-0 self-start sm:self-center transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              <span>फ्री सब्सक्राइब करें</span>
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}

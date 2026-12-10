/* eslint-disable @next/next/no-img-element */
'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import {
  Download, Search, Eye, Folder, Layers
} from 'lucide-react';
import { db, CustomPage } from '@/services/db';
import { useTranslation } from '@/context/LocaleContext';
import ShareButton from '@/components/ShareButton';
import Image from 'next/image';

interface ResourceItem {
  id: string;
  title: string;
  size?: string;
  type: string;
  downloadCount: number;
  url: string;
  category?: string;
  subcategory?: string;
}

interface PYQItem {
  id: string;
  paperName?: string;
  description?: string;
  stage?: string;
  year?: number | string;
  exam?: { name?: string };
  examId?: string;
  questionPaper?: { storagePath?: string; url?: string; path?: string } | string | null;
  answerKey?: { storagePath?: string; url?: string; path?: string } | string | null;
  solution?: { storagePath?: string; url?: string; path?: string } | string | null;
}

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000';

export default function DedicatedDownloadsPage() {
  const { t, locale } = useTranslation();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<'ALL' | 'CURRENT_AFFAIRS' | 'PYQ' | 'R_AND_M' | 'USEFUL_DOCUMENTS'>('ALL');
  const [activeExam, setActiveExam] = useState<'ALL' | 'UPSC' | 'STATE_PCS' | 'PES'>('ALL');
  const [resourcesList, setResourcesList] = useState<ResourceItem[]>([]);
  const [customDownloadPages, setCustomDownloadPages] = useState<CustomPage[]>([]);
  const [allPagesList, setAllPagesList] = useState<CustomPage[]>([]);
  const [pyqList, setPyqList] = useState<PYQItem[]>([]);
  const [starterPhone, setStarterPhone] = useState('');

  useEffect(() => {
    const loadData = async () => {
      try {
        const [res, pages, pyqRes] = await Promise.all([
          db.getResources(),
          db.getCustomPages(true),
          fetch(`${BACKEND_URL}/api/pyqs?limit=500`).then(r => r.json()).catch(() => null)
        ]);
        if (res && res.length > 0) setResourcesList(res);
        if (pages && pages.length > 0) {
          const CORE_SLUGS = new Set([
            'downloads/fa-publication', 'fa-publication',
            'downloads/fa-publications', 'fa-publications',
            'downloads/fa_publications', 'fa_publications',
            'downloads/useful-documents', 'useful-documents',
            'downloads/rapid-revision', 'rapid-revision',
            'downloads/value-added-mains', 'value-added-mains',
            'downloads/toppers-copies', 'toppers-copies',
            'downloads/quick-revision-material', 'quick-revision-material',
            'downloads/ncert', 'ncert',
            'downloads/pyq', 'pyq'
          ]);
          const downloadPages = pages.filter(
            (p: CustomPage) => !CORE_SLUGS.has(p.slug) && (p.showLocation === 'DOWNLOADS_HUB' || p.slug.startsWith('downloads/') || (p.downloadItems && p.downloadItems.length > 0))
          );
          setCustomDownloadPages(downloadPages);
          setAllPagesList(pages);
        }
        if (pyqRes && pyqRes.success && Array.isArray(pyqRes.data)) {
          setPyqList(pyqRes.data);
        }
      } catch (err) {
        console.error('Failed loading downloads hub:', err);
      }
    };
    loadData();
  }, []);

  const resolveUrl = (url: string) => {
    if (!url) return '';
    if (url.startsWith('http://') || url.startsWith('https://')) return url;
    if (url.startsWith('/api/')) return `${BACKEND_URL}${url}`;
    return `${BACKEND_URL}/${url.replace(/^\//, '')}`;
  };

  const getMediaFilePath = (media: { storagePath?: string; url?: string; path?: string } | string | null | undefined): string => {
    if (!media) return '';
    if (typeof media === 'string') return media;
    return media.storagePath || media.url || media.path || '';
  };

  // Universal search results across both Resources list AND Custom Download Pages & Embedded Files
  const searchResults = useMemo(() => {
    if (!searchQuery.trim()) return null;
    const q = searchQuery.toLowerCase();

    const matches: Array<{
      id: string;
      title: string;
      description?: string;
      type: string;
      size?: string;
      url: string;
      pageTitle: string;
      pageSlug: string;
    }> = [];

    // Search inside resourcesList
    resourcesList.forEach(res => {
      if ((res.title || '').toLowerCase().includes(q) || (res.category || '').toLowerCase().includes(q)) {
        matches.push({
          id: res.id,
          title: res.title,
          type: res.type || 'PDF',
          size: res.size,
          url: res.url,
          pageTitle: res.category || 'General Resource',
          pageSlug: 'downloads'
        });
      }
    });

    // Search inside custom download pages & embedded downloadItems
    customDownloadPages.forEach(page => {
      const pageTitleMatch = (page.title || '').toLowerCase().includes(q) || (page.slug || '').toLowerCase().includes(q);
      const cleanSlug = page.slug.startsWith('downloads/') ? page.slug : `downloads/${page.slug}`;

      (page.downloadItems || []).forEach(item => {
        if (pageTitleMatch || (item.title || '').toLowerCase().includes(q) || (item.description || '').toLowerCase().includes(q)) {
          matches.push({
            id: item.id,
            title: item.title,
            description: item.description,
            type: item.type || 'PDF',
            size: item.size,
            url: item.url,
            pageTitle: page.title,
            pageSlug: cleanSlug
          });
        }
      });
    });

    // Universal Search inside PYQ Vault (Exams & Individual Question Papers / Answer Keys / Solutions)
    pyqList.forEach(pyq => {
      const examName = pyq.exam?.name || pyq.examId || 'BPSC Exam';
      const paperName = pyq.paperName || '';
      const description = pyq.description || '';
      const stage = pyq.stage || 'PYQ';
      const year = pyq.year || '';

      if (
        paperName.toLowerCase().includes(q) ||
        examName.toLowerCase().includes(q) ||
        description.toLowerCase().includes(q) ||
        String(year).includes(q) ||
        stage.toLowerCase().includes(q)
      ) {
        // Question Paper match
        if (pyq.questionPaper) {
          const paperPath = getMediaFilePath(pyq.questionPaper);
          matches.push({
            id: `pyq-qp-${pyq.id}`,
            title: `${paperName} (${year} ${stage})`,
            description: `Official ${examName} Question Paper - ${stage} Stage`,
            type: 'PYQ PDF',
            size: 'PDF',
            url: paperPath,
            pageTitle: `PYQ• ${examName}`,
            pageSlug: 'downloads/pyq'
          });
        }

        // Answer Key match
        if (pyq.answerKey) {
          const keyPath = getMediaFilePath(pyq.answerKey);
          matches.push({
            id: `pyq-ak-${pyq.id}`,
            title: `${paperName} Answer Key (${year})`,
            description: `Official Answer Key for ${examName} - ${paperName}`,
            type: 'ANSWER KEY',
            size: 'PDF',
            url: keyPath,
            pageTitle: `PYQ • ${examName}`,
            pageSlug: 'downloads/pyq'
          });
        }

        // Solution match
        if (pyq.solution) {
          const solPath = getMediaFilePath(pyq.solution);
          matches.push({
            id: `pyq-sol-${pyq.id}`,
            title: `${paperName} Solution (${year})`,
            description: `Detailed Solution & Explanation for ${examName} - ${paperName}`,
            type: 'SOLUTION',
            size: 'PDF',
            url: solPath,
            pageTitle: `PYQ • ${examName}`,
            pageSlug: 'downloads/pyq'
          });
        }
      }
    });

    return matches;
  }, [searchQuery, resourcesList, customDownloadPages, pyqList]);

  return (
    <div className="min-h-screen bg-[var(--bg-color)]">
      {/* ── 1. Dark Hero Banner (Exact FreeResources Screenshot) ── */}
      <div className="bg-[#111] text-white border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7 space-y-4">
              <div className="space-y-1.5">
                <p className="text-xs font-bold text-[#F28C00]">
                  Home › Free Resources
                </p>
                <h1 className="text-3xl sm:text-4xl font-heading font-black text-white leading-tight tracking-tight">
                  {t("downloads.title") || "Free study material for every exam"}
                </h1>
                <p className="text-xs sm:text-sm text-slate-300 max-w-xl">
                  PYQs, mock tests, NCERTs, notes and PDFs — no login needed for
                  most.
                </p>
              </div>

              {/* Search */}
              <div className="relative max-w-lg">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                <input
                  type="text"
                  id="downloads-search"
                  placeholder={
                    t("downloads.searchPlaceholder") ||
                    "Search PYQs, notes, PDFs..."
                  }
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-11 pr-4 py-3 text-sm bg-white border border-white/20 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#F28C00] text-slate-900 placeholder-slate-500 font-medium shadow-sm"
                />
              </div>

              {/* Quick Filter Pills */}
              <div className="flex flex-wrap gap-2 pt-1">
                {[
                  { label: "All exams", exam: "ALL" as const, query: "" },
                  { label: "UPSC", exam: "UPSC" as const, query: "" },
                  { label: "State PCS", exam: "STATE_PCS" as const, query: "" },
                  { label: "PES", exam: "PES" as const, query: "" },
                  { label: "Hindi", exam: null, query: "Hindi" },
                  { label: "English", exam: null, query: "English" },
                ].map((pill) => {
                  const isActive = pill.exam
                    ? activeExam === pill.exam && !searchQuery
                    : searchQuery.toLowerCase() === pill.query.toLowerCase() &&
                      pill.query !== "";
                  return (
                    <button
                      key={pill.label}
                      type="button"
                      onClick={() => {
                        if (pill.exam) {
                          setActiveExam(pill.exam);
                          setSearchQuery("");
                        } else {
                          setSearchQuery(pill.query);
                        }
                      }}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                        isActive
                          ? "bg-[#F28C00] text-[#111]"
                          : "border border-white/25 text-slate-200 hover:border-[#F28C00] hover:text-white"
                      }`}
                    >
                      {pill.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right Bookshelf Graphic Card (Matches Screenshot) */}
            <div className="lg:col-span-5 hidden sm:block">
              <div className="rounded-2xl bg-[#EEF4F8] dark:bg-slate-800 p-5 flex items-center justify-center shadow-inner">
                <svg
                  viewBox="0 0 360 190"
                  className="w-full max-w-[340px] h-auto"
                  aria-hidden="true"
                >
                  {/* Shelf 1 */}
                  <rect
                    x="20"
                    y="56"
                    width="320"
                    height="6"
                    rx="2"
                    fill="#5D4037"
                  />
                  <rect
                    x="42"
                    y="16"
                    width="18"
                    height="40"
                    rx="2"
                    fill="#8B1A2B"
                  />
                  <rect
                    x="64"
                    y="20"
                    width="16"
                    height="36"
                    rx="2"
                    fill="#1E3A8A"
                  />
                  <rect
                    x="84"
                    y="14"
                    width="20"
                    height="42"
                    rx="2"
                    fill="#F28C00"
                  />
                  <rect
                    x="108"
                    y="22"
                    width="15"
                    height="34"
                    rx="2"
                    fill="#166534"
                  />
                  <rect
                    x="128"
                    y="18"
                    width="18"
                    height="38"
                    rx="2"
                    fill="#111827"
                  />
                  <rect
                    x="150"
                    y="15"
                    width="16"
                    height="41"
                    rx="2"
                    fill="#D97706"
                  />
                  <rect
                    x="170"
                    y="20"
                    width="20"
                    height="36"
                    rx="2"
                    fill="#0F766E"
                  />
                  <rect
                    x="195"
                    y="14"
                    width="18"
                    height="42"
                    rx="2"
                    fill="#8B1A2B"
                  />
                  <rect
                    x="218"
                    y="22"
                    width="16"
                    height="34"
                    rx="2"
                    fill="#334155"
                  />
                  <rect
                    x="238"
                    y="16"
                    width="20"
                    height="40"
                    rx="2"
                    fill="#1D4ED8"
                  />
                  <rect
                    x="262"
                    y="18"
                    width="16"
                    height="38"
                    rx="2"
                    fill="#B45309"
                  />
                  <rect
                    x="282"
                    y="14"
                    width="18"
                    height="42"
                    rx="2"
                    fill="#15803D"
                  />
                  <rect
                    x="304"
                    y="20"
                    width="16"
                    height="36"
                    rx="2"
                    fill="#111827"
                  />
                  {/* Shelf 2 */}
                  <rect
                    x="20"
                    y="116"
                    width="320"
                    height="6"
                    rx="2"
                    fill="#5D4037"
                  />
                  <rect
                    x="36"
                    y="76"
                    width="20"
                    height="40"
                    rx="2"
                    fill="#1D4ED8"
                  />
                  <rect
                    x="60"
                    y="80"
                    width="16"
                    height="36"
                    rx="2"
                    fill="#F28C00"
                  />
                  <rect
                    x="80"
                    y="74"
                    width="18"
                    height="42"
                    rx="2"
                    fill="#166534"
                  />
                  <rect
                    x="102"
                    y="82"
                    width="16"
                    height="34"
                    rx="2"
                    fill="#8B1A2B"
                  />
                  <rect
                    x="122"
                    y="76"
                    width="20"
                    height="40"
                    rx="2"
                    fill="#111827"
                  />
                  <rect
                    x="146"
                    y="78"
                    width="18"
                    height="38"
                    rx="2"
                    fill="#0F766E"
                  />
                  <rect
                    x="168"
                    y="74"
                    width="16"
                    height="42"
                    rx="2"
                    fill="#D97706"
                  />
                  <rect
                    x="188"
                    y="80"
                    width="20"
                    height="36"
                    rx="2"
                    fill="#1E3A8A"
                  />
                  <rect
                    x="212"
                    y="76"
                    width="18"
                    height="40"
                    rx="2"
                    fill="#8B1A2B"
                  />
                  <rect
                    x="234"
                    y="82"
                    width="16"
                    height="34"
                    rx="2"
                    fill="#15803D"
                  />
                  <rect
                    x="254"
                    y="74"
                    width="20"
                    height="42"
                    rx="2"
                    fill="#111827"
                  />
                  <rect
                    x="278"
                    y="78"
                    width="18"
                    height="38"
                    rx="2"
                    fill="#F28C00"
                  />
                  <rect
                    x="300"
                    y="76"
                    width="18"
                    height="40"
                    rx="2"
                    fill="#334155"
                  />
                  {/* Shelf 3 */}
                  <rect
                    x="20"
                    y="176"
                    width="320"
                    height="6"
                    rx="2"
                    fill="#5D4037"
                  />
                  <rect
                    x="44"
                    y="136"
                    width="18"
                    height="40"
                    rx="2"
                    fill="#F28C00"
                  />
                  <rect
                    x="66"
                    y="140"
                    width="16"
                    height="36"
                    rx="2"
                    fill="#111827"
                  />
                  <rect
                    x="86"
                    y="134"
                    width="20"
                    height="42"
                    rx="2"
                    fill="#8B1A2B"
                  />
                  <rect
                    x="110"
                    y="142"
                    width="18"
                    height="34"
                    rx="2"
                    fill="#1D4ED8"
                  />
                  <rect
                    x="132"
                    y="136"
                    width="16"
                    height="40"
                    rx="2"
                    fill="#166534"
                  />
                  <rect
                    x="152"
                    y="138"
                    width="20"
                    height="38"
                    rx="2"
                    fill="#B45309"
                  />
                  <rect
                    x="176"
                    y="134"
                    width="18"
                    height="42"
                    rx="2"
                    fill="#1E3A8A"
                  />
                  <rect
                    x="198"
                    y="140"
                    width="16"
                    height="36"
                    rx="2"
                    fill="#0F766E"
                  />
                  <rect
                    x="218"
                    y="136"
                    width="20"
                    height="40"
                    rx="2"
                    fill="#F28C00"
                  />
                  <rect
                    x="242"
                    y="142"
                    width="18"
                    height="34"
                    rx="2"
                    fill="#8B1A2B"
                  />
                  <rect
                    x="264"
                    y="134"
                    width="16"
                    height="42"
                    rx="2"
                    fill="#111827"
                  />
                  <rect
                    x="284"
                    y="138"
                    width="20"
                    height="38"
                    rx="2"
                    fill="#15803D"
                  />
                </svg>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* ── Universal Search Results Overlay / Section ───────────── */}
        {searchResults !== null ? (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <h3 className="font-heading font-bold text-xl text-[var(--text-color)]">
                Search Results for &ldquo;{searchQuery}&rdquo; (
                {searchResults.length} Files Found)
              </h3>
              <button
                onClick={() => setSearchQuery("")}
                className="text-xs text-amber-600 dark:text-amber-400 font-bold hover:underline cursor-pointer"
              >
                Clear Search
              </button>
            </div>

            {searchResults.length === 0 ? (
              <div className="p-12 text-center text-slate-400 font-semibold text-xs bg-[var(--card-bg)] border border-[var(--card-border)] rounded-2xl space-y-2">
                <Layers className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-700" />
                <p>
                  No matching study files or documents found for &ldquo;
                  {searchQuery}&rdquo; across any download pages.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {searchResults.map((item) => (
                  <div
                    key={item.id}
                    className="bg-[var(--card-bg)] border border-[var(--card-border)] p-6 rounded-2xl shadow-xs hover:border-amber-500/50 hover:shadow-xl transition-all flex flex-col justify-between space-y-4 group"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[9px] font-extrabold text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/20 px-2.5 py-0.5 rounded-xl uppercase tracking-wider truncate max-w-[180px]">
                          📍 {item.pageTitle}
                        </span>
                        <span className="text-[9px] font-extrabold text-slate-400 uppercase">
                          {item.type} {item.size ? `• ${item.size}` : ""}
                        </span>
                      </div>

                      <div>
                        <h4 className="font-heading font-bold text-base text-[var(--text-color)] group-hover:text-amber-500 transition-colors leading-snug">
                          {item.title}
                        </h4>
                        {item.description && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed line-clamp-2">
                            {item.description}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="pt-4 border-t border-[var(--card-border)] flex items-center gap-2">
                      <Link
                        href={`/${item.pageSlug}`}
                        className="flex-1 py-2.5 px-3 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-extrabold rounded-xl text-xs flex items-center justify-center gap-1.5 border border-[var(--card-border)] transition-all cursor-pointer"
                      >
                        <Eye className="w-4 h-4 text-amber-500" />
                        <span>Open Page</span>
                      </Link>

                      {item.url && (
                        <a
                          href={resolveUrl(item.url)}
                          download
                          target="_blank"
                          rel="noreferrer"
                          className="flex-1 py-2.5 px-3 bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold rounded-xl text-xs flex items-center justify-center gap-1.5 shadow-md hover:scale-[1.02] transition-all cursor-pointer"
                        >
                          <Download className="w-4 h-4" />
                          <span>{t("downloads.download")}</span>
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          /* Default Page Grid View */
          <div className="space-y-8 pt-4 border-t border-[var(--card-border)]">
            {/* ── Separate Section: Free Mock Tests ── */}
            {/* <section className="rounded-3xl bg-[#FFF6E8] dark:bg-slate-900/70 border border-[#f0e2c8] dark:border-white/10 p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#111] text-[#F28C00] text-[10px] font-black uppercase tracking-wider mb-1">
                    {locale === 'hi' ? 'निःशुल्क ऑनलाइन टेस्ट' : 'Free Mock Tests'}
                  </span>
                  <h2 className="text-xl sm:text-2xl font-heading font-black text-[#111] dark:text-white">
                    {locale === 'hi' ? 'फ्री मॉक टेस्ट और लाइव रैंकिंग' : 'Attempt Free Mock Tests Online'}
                  </h2>
                </div>
                <Link
                  href="/test-series"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#111] hover:bg-slate-800 dark:bg-[#F28C00] dark:text-[#111] text-white text-xs font-extrabold self-start sm:self-center transition-colors"
                >
                  <span>{locale === 'hi' ? 'सभी टेस्ट सीरीज़ देखें →' : 'All Test Series →'}</span>
                </Link>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {[
                  {
                    tag: 'Free · Live Leaderboard',
                    title: 'UPPCS 2026 Prelims — GS Paper 1',
                    desc: 'Timed 150-question paper with bilingual explanations & ranking.',
                    href: '/blog/uppcs-prelims-2026-gs-1-paper',
                  },
                  {
                    tag: 'Free · Live Leaderboard',
                    title: 'UPPCS 2026 Prelims — CSAT (GS-2)',
                    desc: '100-question qualifying paper with instant evaluation.',
                    href: '/blog/uppcs-prelims-2026-csat-paper',
                  },
                  {
                    tag: 'Free · Daily Practice',
                    title: 'Daily Current Affairs Quiz',
                    desc: 'Timed daily MCQs based on News Today & State Specials.',
                    href: '/daily-quiz',
                  },
                ].map((mock) => (
                  <div
                    key={mock.title}
                    className="bg-white dark:bg-slate-900 border border-[#e6e6e6] dark:border-white/10 rounded-2xl p-4 flex flex-col justify-between gap-3 shadow-xs"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#E8F7EE] text-[#127a46] dark:bg-emerald-500/15 dark:text-emerald-400">
                          {mock.tag}
                        </span>
                        <ShareButton title={mock.title} url={mock.href} variant="icon" />
                      </div>
                      <h3 className="font-heading font-black text-base text-[var(--text-color)]">{mock.title}</h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{mock.desc}</p>
                    </div>
                    <Link
                      href={mock.href}
                      className="block w-full text-center py-2 rounded-xl bg-[#F28C00] hover:bg-amber-400 text-[#111] text-xs font-extrabold transition-colors"
                    >
                      Start Test →
                    </Link>
                  </div>
                ))}
              </div>
            </section> */}

            {/* ── Reorganized Resources Header & Category/Exam Filters ── */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { key: "ALL", label: "All Resources" },
                    { key: "CURRENT_AFFAIRS", label: "Current Affairs" },
                    { key: "PYQ", label: "PYQ" },
                    { key: "R_AND_M", label: "R&M (Rapid Revision)" },
                    { key: "USEFUL_DOCUMENTS", label: "Useful Documents" },
                  ] as const
                ).map((cat) => (
                  <button
                    key={cat.key}
                    type="button"
                    onClick={() => setActiveCategory(cat.key)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
                      activeCategory === cat.key
                        ? "bg-[#111] text-white border-[#111] dark:bg-[#F28C00] dark:text-[#111] dark:border-[#F28C00]"
                        : "bg-[var(--card-bg)] border-[var(--card-border)] hover:border-[#F28C00]"
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { key: "ALL", label: "All Exams" },
                    { key: "UPSC", label: "UPSC" },
                    { key: "STATE_PCS", label: "State PCS" },
                    { key: "PES", label: "PES" },
                  ] as const
                ).map((ex) => (
                  <button
                    key={ex.key}
                    type="button"
                    onClick={() => setActiveExam(ex.key)}
                    className={`px-3 py-1 rounded-lg text-[11px] font-extrabold border transition-colors cursor-pointer ${
                      activeExam === ex.key
                        ? "bg-[#8B1A2B] text-white border-[#8B1A2B]"
                        : "bg-transparent border-[var(--card-border)] text-slate-500 hover:border-[#8B1A2B]"
                    }`}
                  >
                    {ex.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {(
                [
                  {
                    href: "/current-affairs",
                    catKey: "CURRENT_AFFAIRS",
                    exams: ["UPSC", "STATE_PCS", "PES"],
                    title: t(
                      "downloadsHub.currentAffairsTitle",
                      locale === "hi"
                        ? "करंट अफेयर्स PDFs"
                        : "Current Affairs PDFs",
                    ),
                    desc:
                      locale === "hi"
                        ? "न्यूज़ टुडे, मासिक पत्रिका और राज्य विशेष अंक।"
                        : "News Today, monthly magazine and state editions.",
                    accent: "bg-[#EEF4F8] dark:bg-blue-500/10",
                    logoUrl: undefined,
                    icon: (
                      <svg
                        viewBox="0 0 220 96"
                        className="w-44 h-auto"
                        aria-hidden="true"
                      >
                        <rect
                          x="28"
                          y="16"
                          width="84"
                          height="64"
                          rx="6"
                          fill="#FFFFFF"
                          stroke="#CBD5E1"
                          strokeWidth="2"
                        />
                        <rect
                          x="38"
                          y="26"
                          width="32"
                          height="22"
                          rx="3"
                          fill="#F28C00"
                        />
                        <rect
                          x="76"
                          y="26"
                          width="26"
                          height="5"
                          rx="2"
                          fill="#111827"
                        />
                        <rect
                          x="76"
                          y="36"
                          width="26"
                          height="4"
                          rx="2"
                          fill="#CBD5E1"
                        />
                        <rect
                          x="38"
                          y="56"
                          width="64"
                          height="4"
                          rx="2"
                          fill="#CBD5E1"
                        />
                        <rect
                          x="38"
                          y="66"
                          width="52"
                          height="4"
                          rx="2"
                          fill="#CBD5E1"
                        />
                        <circle cx="158" cy="48" r="28" fill="#2563EB" />
                        <path
                          d="M142 36 Q156 28 168 40 Q162 56 146 58 Z"
                          fill="#10B981"
                        />
                        <path
                          d="M164 50 Q176 46 180 58 Q168 68 158 62 Z"
                          fill="#10B981"
                        />
                      </svg>
                    ),
                    links: [
                      {
                        label: "Monthly Magazine",
                        href: "/current-affairs/monthly",
                      },
                      {
                        label: "State Specials",
                        href: "/current-affairs/daily?topic=bihar",
                      },
                      {
                        label: "Yearly ORBIT",
                        href: "/current-affairs/yearly",
                      },
                    ],
                  },
                  {
                    href: "/downloads/pyq",
                    catKey: "PYQ",
                    exams: ["UPSC", "STATE_PCS", "PES"],
                    title: t(
                      "downloadsHub.pyqTitle",
                      locale === "hi"
                        ? "पीवाइक्यू (PYQ)"
                        : "Previous Year Questions",
                    ),
                    desc:
                      locale === "hi"
                        ? "वर्ष-वार और विषय-वार हल प्रश्न-पत्र।"
                        : "Year-wise and subject-wise, with answers.",
                    accent: "bg-[#FFF6E8] dark:bg-amber-500/10",
                    logoUrl: allPagesList.find(
                      (p) => p.slug === "downloads/pyq" || p.slug === "pyq",
                    )?.logoUrl,
                    icon: (
                      <svg
                        viewBox="0 0 220 96"
                        className="w-44 h-auto"
                        aria-hidden="true"
                      >
                        <rect
                          x="34"
                          y="10"
                          width="76"
                          height="78"
                          rx="6"
                          fill="#FFFFFF"
                          stroke="#E2E8F0"
                          strokeWidth="2"
                        />
                        <rect
                          x="44"
                          y="18"
                          width="56"
                          height="8"
                          rx="3"
                          fill="#CBD5E1"
                        />
                        <circle cx="52" cy="36" r="4" fill="#F28C00" />
                        <circle cx="65" cy="36" r="4" fill="#E2E8F0" />
                        <circle cx="78" cy="36" r="4" fill="#E2E8F0" />
                        <circle cx="91" cy="36" r="4" fill="#E2E8F0" />
                        <circle cx="52" cy="50" r="4" fill="#E2E8F0" />
                        <circle cx="65" cy="50" r="4" fill="#111827" />
                        <circle cx="78" cy="50" r="4" fill="#E2E8F0" />
                        <circle cx="91" cy="50" r="4" fill="#E2E8F0" />
                        <circle cx="52" cy="64" r="4" fill="#E2E8F0" />
                        <circle cx="65" cy="64" r="4" fill="#E2E8F0" />
                        <circle cx="78" cy="64" r="4" fill="#8B1A2B" />
                        <circle cx="91" cy="64" r="4" fill="#E2E8F0" />
                        <circle cx="52" cy="78" r="4" fill="#E2E8F0" />
                        <circle cx="65" cy="78" r="4" fill="#F28C00" />
                        <circle cx="78" cy="78" r="4" fill="#E2E8F0" />
                        <circle cx="91" cy="78" r="4" fill="#E2E8F0" />
                        <circle cx="152" cy="50" r="28" fill="#8B1A2B" />
                        <circle cx="152" cy="50" r="22" fill="#FFFFFF" />
                        <line
                          x1="152"
                          y1="50"
                          x2="152"
                          y2="34"
                          stroke="#111827"
                          strokeWidth="3"
                          strokeLinecap="round"
                        />
                        <line
                          x1="152"
                          y1="50"
                          x2="165"
                          y2="54"
                          stroke="#F28C00"
                          strokeWidth="3"
                          strokeLinecap="round"
                        />
                      </svg>
                    ),
                    links: [
                      { label: "UPSC Prelims & Mains", href: "/pyq" },
                      { label: "State PCS (BPSC & UPPCS)", href: "/pyq" },
                      { label: "PES Question Papers", href: "/pyq" },
                    ],
                  },

                  {
                    href: "/downloads/rapid-revision",
                    catKey: "R_AND_M",
                    exams: ["UPSC", "STATE_PCS", "PES"],
                    title: t(
                      "downloadsHub.rapidRevisionTitle",
                      locale === "hi"
                        ? "रैपिड रिवीज़न (RRM)"
                        : "Rapid Revision (RRM)",
                    ),
                    desc:
                      locale === "hi"
                        ? "आखिरी महीने के लिए विषय-वार संक्षिप्त नोट्स।"
                        : "Subject-wise short notes for last-month revision.",
                    accent: "bg-[#FFF3E0] dark:bg-orange-500/10",
                    logoUrl: allPagesList.find(
                      (p) =>
                        p.slug === "downloads/rapid-revision" ||
                        p.slug === "rapid-revision",
                    )?.logoUrl,
                    icon: (
                      <svg
                        viewBox="0 0 220 96"
                        className="w-44 h-auto"
                        aria-hidden="true"
                      >
                        <rect
                          x="64"
                          y="14"
                          width="66"
                          height="72"
                          rx="6"
                          fill="#8B1A2B"
                        />
                        <rect
                          x="80"
                          y="10"
                          width="66"
                          height="76"
                          rx="6"
                          fill="#111827"
                        />
                        <rect
                          x="80"
                          y="10"
                          width="10"
                          height="76"
                          rx="2"
                          fill="#F28C00"
                        />
                        <text
                          x="118"
                          y="42"
                          textAnchor="middle"
                          fill="#F28C00"
                          fontSize="11"
                          fontWeight="800"
                        >
                          RRM
                        </text>
                        <rect
                          x="98"
                          y="52"
                          width="36"
                          height="4"
                          rx="2"
                          fill="#FFFFFF"
                          opacity="0.7"
                        />
                        <rect
                          x="102"
                          y="61"
                          width="28"
                          height="4"
                          rx="2"
                          fill="#FFFFFF"
                          opacity="0.45"
                        />
                      </svg>
                    ),
                    links: [
                      {
                        label: "Polity RRM",
                        href: "/downloads/rapid-revision",
                      },
                      {
                        label: "History RRM",
                        href: "/downloads/rapid-revision",
                      },
                      {
                        label: "Geography & Economy RRM",
                        href: "/downloads/rapid-revision",
                      },
                    ],
                  },
                  {
                    href: "/downloads/value-added-mains",
                    catKey: "R_AND_M",
                    exams: ["UPSC", "STATE_PCS"],
                    title: t(
                      "downloadsHub.valMainsTitle",
                      locale === "hi"
                        ? "मेन्स वैल्यू-ऐडेड सामग्री"
                        : "Mains Value-Added Material",
                    ),
                    desc:
                      locale === "hi"
                        ? "आँकड़े, उदाहरण, केस स्टडी और कोट्स।"
                        : "Data, examples, case studies and quotes.",
                    accent: "bg-[#FCEEF3] dark:bg-rose-500/10",
                    logoUrl: allPagesList.find(
                      (p) =>
                        p.slug === "downloads/value-added-mains" ||
                        p.slug === "value-added-mains",
                    )?.logoUrl,
                    icon: (
                      <svg
                        viewBox="0 0 220 96"
                        className="w-44 h-auto"
                        aria-hidden="true"
                      >
                        <rect
                          x="44"
                          y="14"
                          width="96"
                          height="68"
                          rx="6"
                          fill="#FFFFFF"
                          stroke="#E2E8F0"
                          strokeWidth="2"
                        />
                        <rect
                          x="54"
                          y="26"
                          width="52"
                          height="6"
                          rx="2"
                          fill="#111827"
                        />
                        <rect
                          x="54"
                          y="40"
                          width="74"
                          height="5"
                          rx="2"
                          fill="#CBD5E1"
                        />
                        <rect
                          x="54"
                          y="51"
                          width="66"
                          height="5"
                          rx="2"
                          fill="#CBD5E1"
                        />
                        <rect
                          x="54"
                          y="62"
                          width="58"
                          height="5"
                          rx="2"
                          fill="#CBD5E1"
                        />
                        <path
                          d="M138 66 L174 28 L182 36 L146 74 L134 76 Z"
                          fill="#8B1A2B"
                        />
                        <path
                          d="M174 28 L180 22 L188 30 L182 36 Z"
                          fill="#F28C00"
                        />
                      </svg>
                    ),
                    links: [
                      {
                        label: "GS Model Answer Booklet",
                        href: "/downloads/value-added-mains",
                      },
                      {
                        label: "Ethics Case Studies",
                        href: "/downloads/value-added-mains",
                      },
                      {
                        label: "Essay Quotes & Data",
                        href: "/downloads/value-added-mains",
                      },
                    ],
                  },
                  {
                    href: "/downloads/ncert",
                    catKey: "R_AND_M",
                    exams: ["UPSC", "STATE_PCS", "PES"],
                    title: t(
                      "downloadsHub.ncertTitle",
                      locale === "hi" ? "एनसीईआरटी लाइब्रेरी" : "NCERT Library",
                    ),
                    desc:
                      locale === "hi"
                        ? "कक्षा 6 से 12 तक हिंदी व अंग्रेज़ी में पढ़ें।"
                        : "Read online in Hindi and English, class 6–12.",
                    accent: "bg-[#EEF4F8] dark:bg-blue-500/10",
                    logoUrl: allPagesList.find(
                      (p) => p.slug === "downloads/ncert" || p.slug === "ncert",
                    )?.logoUrl,
                    icon: (
                      <svg
                        viewBox="0 0 220 96"
                        className="w-44 h-auto"
                        aria-hidden="true"
                      >
                        <rect
                          x="24"
                          y="34"
                          width="172"
                          height="5"
                          rx="2"
                          fill="#78350F"
                        />
                        <rect
                          x="24"
                          y="62"
                          width="172"
                          height="5"
                          rx="2"
                          fill="#78350F"
                        />
                        <rect
                          x="24"
                          y="88"
                          width="172"
                          height="5"
                          rx="2"
                          fill="#78350F"
                        />
                        <rect
                          x="34"
                          y="10"
                          width="14"
                          height="24"
                          rx="2"
                          fill="#991B1B"
                        />
                        <rect
                          x="52"
                          y="12"
                          width="14"
                          height="22"
                          rx="2"
                          fill="#D97706"
                        />
                        <rect
                          x="70"
                          y="9"
                          width="14"
                          height="25"
                          rx="2"
                          fill="#0F766E"
                        />
                        <rect
                          x="88"
                          y="14"
                          width="14"
                          height="20"
                          rx="2"
                          fill="#1D4ED8"
                        />
                        <rect
                          x="106"
                          y="10"
                          width="14"
                          height="24"
                          rx="2"
                          fill="#F28C00"
                        />
                        <rect
                          x="124"
                          y="12"
                          width="14"
                          height="22"
                          rx="2"
                          fill="#374151"
                        />
                        <rect
                          x="142"
                          y="9"
                          width="14"
                          height="25"
                          rx="2"
                          fill="#15803D"
                        />
                        <rect
                          x="160"
                          y="11"
                          width="14"
                          height="23"
                          rx="2"
                          fill="#7C2D12"
                        />
                        <rect
                          x="38"
                          y="39"
                          width="14"
                          height="23"
                          rx="2"
                          fill="#1D4ED8"
                        />
                        <rect
                          x="56"
                          y="42"
                          width="14"
                          height="20"
                          rx="2"
                          fill="#15803D"
                        />
                        <rect
                          x="74"
                          y="39"
                          width="14"
                          height="23"
                          rx="2"
                          fill="#F28C00"
                        />
                        <rect
                          x="92"
                          y="41"
                          width="14"
                          height="21"
                          rx="2"
                          fill="#991B1B"
                        />
                        <rect
                          x="110"
                          y="39"
                          width="14"
                          height="23"
                          rx="2"
                          fill="#0F766E"
                        />
                        <rect
                          x="128"
                          y="42"
                          width="14"
                          height="20"
                          rx="2"
                          fill="#B45309"
                        />
                        <rect
                          x="146"
                          y="39"
                          width="14"
                          height="23"
                          rx="2"
                          fill="#111827"
                        />
                        <rect
                          x="44"
                          y="67"
                          width="14"
                          height="21"
                          rx="2"
                          fill="#D97706"
                        />
                        <rect
                          x="62"
                          y="69"
                          width="14"
                          height="19"
                          rx="2"
                          fill="#111827"
                        />
                        <rect
                          x="80"
                          y="67"
                          width="14"
                          height="21"
                          rx="2"
                          fill="#991B1B"
                        />
                        <rect
                          x="98"
                          y="68"
                          width="14"
                          height="20"
                          rx="2"
                          fill="#0F766E"
                        />
                        <rect
                          x="116"
                          y="67"
                          width="14"
                          height="21"
                          rx="2"
                          fill="#1D4ED8"
                        />
                        <rect
                          x="134"
                          y="69"
                          width="14"
                          height="19"
                          rx="2"
                          fill="#15803D"
                        />
                        <rect
                          x="152"
                          y="67"
                          width="14"
                          height="21"
                          rx="2"
                          fill="#F28C00"
                        />
                      </svg>
                    ),
                    links: [
                      { label: "History", href: "/downloads/ncert" },
                      { label: "Geography", href: "/downloads/ncert" },
                      { label: "Polity & Economy", href: "/downloads/ncert" },
                    ],
                  },
                  {
                    href: "/downloads/toppers-copies",
                    catKey: "USEFUL_DOCUMENTS",
                    exams: ["UPSC", "STATE_PCS"],
                    title:
                      t("mega.resources.toppersCopies") || "Toppers' Copies",
                    desc:
                      locale === "hi"
                        ? "स्ट्रक्चर और प्रेज़ेंटेशन सीखने के लिए असली कॉपियाँ।"
                        : "Real answer copies to study structure and presentation.",
                    accent: "bg-[#FFF6E8] dark:bg-teal-500/10",
                    logoUrl: allPagesList.find(
                      (p) =>
                        p.slug === "downloads/toppers-copies" ||
                        p.slug === "toppers-copies",
                    )?.logoUrl,
                    icon: (
                      <svg
                        viewBox="0 0 220 96"
                        className="w-44 h-auto"
                        aria-hidden="true"
                      >
                        <rect
                          x="38"
                          y="12"
                          width="84"
                          height="74"
                          rx="6"
                          fill="#FFFFFF"
                          stroke="#E2E8F0"
                          strokeWidth="2"
                        />
                        <rect
                          x="48"
                          y="22"
                          width="46"
                          height="5"
                          rx="2"
                          fill="#CBD5E1"
                        />
                        <rect
                          x="48"
                          y="34"
                          width="62"
                          height="4"
                          rx="2"
                          fill="#E2E8F0"
                        />
                        <rect
                          x="48"
                          y="44"
                          width="56"
                          height="4"
                          rx="2"
                          fill="#E2E8F0"
                        />
                        <rect
                          x="48"
                          y="54"
                          width="60"
                          height="4"
                          rx="2"
                          fill="#E2E8F0"
                        />
                        <circle cx="154" cy="36" r="22" fill="#8B1A2B" />
                        <text
                          x="154"
                          y="41"
                          textAnchor="middle"
                          fill="#FFFFFF"
                          fontSize="13"
                          fontWeight="800"
                        >
                          8/10
                        </text>
                        <path
                          d="M132 76 L176 62 L178 67 L134 81 Z"
                          fill="#8B1A2B"
                        />
                      </svg>
                    ),
                    links: [
                      {
                        label: "GS Answer Copies",
                        href: "/downloads/toppers-copies",
                      },
                      {
                        label: "Essay Copies",
                        href: "/downloads/toppers-copies",
                      },
                      {
                        label: "Optional Copies",
                        href: "/downloads/toppers-copies",
                      },
                    ],
                  },
                  {
                    href: "/syllabus-strategy",
                    catKey: "USEFUL_DOCUMENTS",
                    exams: ["UPSC", "STATE_PCS", "PES"],
                    title:
                      locale === "hi"
                        ? "सिलेबस और रणनीति"
                        : "Syllabus & Strategy",
                    desc:
                      locale === "hi"
                        ? "परीक्षा पैटर्न, विस्तृत सिलेबस और तैयारी गाइड।"
                        : "Exam pattern, detailed syllabus and how to start.",
                    accent: "bg-[#F8F4EE] dark:bg-amber-500/10",
                    logoUrl: undefined,
                    icon: (
                      <svg
                        viewBox="0 0 220 96"
                        className="w-44 h-auto"
                        aria-hidden="true"
                      >
                        <polygon points="110,12 46,38 174,38" fill="#1F2937" />
                        <rect
                          x="42"
                          y="38"
                          width="136"
                          height="7"
                          fill="#F28C00"
                        />
                        <rect
                          x="56"
                          y="45"
                          width="12"
                          height="34"
                          fill="#FFFFFF"
                          stroke="#CBD5E1"
                        />
                        <rect
                          x="84"
                          y="45"
                          width="12"
                          height="34"
                          fill="#FFFFFF"
                          stroke="#CBD5E1"
                        />
                        <rect
                          x="124"
                          y="45"
                          width="12"
                          height="34"
                          fill="#FFFFFF"
                          stroke="#CBD5E1"
                        />
                        <rect
                          x="152"
                          y="45"
                          width="12"
                          height="34"
                          fill="#FFFFFF"
                          stroke="#CBD5E1"
                        />
                        <rect
                          x="36"
                          y="79"
                          width="148"
                          height="9"
                          rx="2"
                          fill="#8B1A2B"
                        />
                      </svg>
                    ),
                    links: [
                      {
                        label: "UPSC Syllabus",
                        href: "/syllabus-strategy#syllabus",
                      },
                      {
                        label: "BPSC Mains Detailed Syllabus",
                        href: "/syllabus-strategy#syllabus",
                      },
                      {
                        label: "UP-PCS Exam Pattern & Syllabus",
                        href: "/syllabus-strategy#strategy",
                      },
                    ],
                  },
                  {
                    href: "/downloads/useful-documents",
                    catKey: "USEFUL_DOCUMENTS",
                    exams: ["UPSC", "STATE_PCS", "PES"],
                    title: t(
                      "downloadsHub.usefulDocumentsTitle",
                      locale === "hi" ? "उपयोगी दस्तावेज" : "Useful Documents",
                    ),
                    desc:
                      locale === "hi"
                        ? "अधिसूचनाएँ, परीक्षा कैलेंडर और आधिकारिक PDFs।"
                        : "Notifications, calendars and official PDFs.",
                    accent: "bg-[#EEF4F8] dark:bg-rose-500/10",
                    logoUrl: (() => {
                      const udPage = allPagesList.find(
                        (p) =>
                          p.slug === "downloads/useful-documents" ||
                          p.slug === "useful-documents",
                      );
                      const logoUrl = udPage?.logoUrl;
                      return logoUrl
                        ? logoUrl.startsWith("http") ||
                          logoUrl.startsWith("data:")
                          ? logoUrl
                          : `${BACKEND_URL}/${logoUrl.replace(/^\//, "")}`
                        : undefined;
                    })(),
                    icon: (
                      <svg
                        viewBox="0 0 220 96"
                        className="w-44 h-auto"
                        aria-hidden="true"
                      >
                        <rect
                          x="64"
                          y="14"
                          width="92"
                          height="72"
                          rx="8"
                          fill="#FFFFFF"
                          stroke="#E2E8F0"
                          strokeWidth="2"
                        />
                        <rect
                          x="64"
                          y="14"
                          width="92"
                          height="18"
                          rx="6"
                          fill="#8B1A2B"
                        />
                        <rect
                          x="78"
                          y="42"
                          width="14"
                          height="10"
                          rx="2"
                          fill="#E2E8F0"
                        />
                        <rect
                          x="103"
                          y="42"
                          width="14"
                          height="10"
                          rx="2"
                          fill="#E2E8F0"
                        />
                        <rect
                          x="128"
                          y="42"
                          width="14"
                          height="10"
                          rx="2"
                          fill="#E2E8F0"
                        />
                        <rect
                          x="78"
                          y="60"
                          width="14"
                          height="10"
                          rx="2"
                          fill="#E2E8F0"
                        />
                        <circle cx="110" cy="65" r="8" fill="#F28C00" />
                        <rect
                          x="128"
                          y="60"
                          width="14"
                          height="10"
                          rx="2"
                          fill="#E2E8F0"
                        />
                      </svg>
                    ),
                    links: [
                      {
                        label: "BPSC Exam Calendar",
                        href: "/downloads/useful-documents",
                      },
                      {
                        label: "Official Notifications",
                        href: "/downloads/useful-documents",
                      },
                      {
                        label: "Important Forms & Lists",
                        href: "/downloads/useful-documents",
                      },
                    ],
                  },
                  {
                    href: "/daily-quiz",
                    catKey: "CURRENT_AFFAIRS",
                    exams: ["UPSC", "STATE_PCS", "PES"],
                    title: t(
                      "downloadsHub.dailyQuizTitle",
                      locale === "hi"
                        ? "दैनिक क्विज़ संग्रह"
                        : "Daily Quiz Archive",
                    ),
                    desc:
                      locale === "hi"
                        ? "तारीख़ और विषय के अनुसार हर पिछली क्विज़।"
                        : "Every past quiz, by date and subject.",
                    accent: "bg-[#18181B]",
                    darkHeader: true,
                    logoUrl: undefined,
                    icon: (
                      <svg
                        viewBox="0 0 220 96"
                        className="w-44 h-auto"
                        aria-hidden="true"
                      >
                        <rect
                          x="26"
                          y="14"
                          width="100"
                          height="68"
                          rx="6"
                          fill="#27272A"
                          stroke="#3F3F46"
                          strokeWidth="1.5"
                        />
                        <rect
                          x="38"
                          y="26"
                          width="54"
                          height="6"
                          rx="2"
                          fill="#10B981"
                        />
                        <rect
                          x="38"
                          y="40"
                          width="76"
                          height="5"
                          rx="2"
                          fill="#52525B"
                        />
                        <rect
                          x="38"
                          y="52"
                          width="66"
                          height="5"
                          rx="2"
                          fill="#52525B"
                        />
                        <rect
                          x="38"
                          y="64"
                          width="44"
                          height="5"
                          rx="2"
                          fill="#F28C00"
                        />
                        <path
                          d="M148 24 H182 V42 C182 54 172 60 165 62 C158 60 148 54 148 42 Z"
                          fill="#F28C00"
                        />
                        <rect
                          x="161"
                          y="62"
                          width="8"
                          height="12"
                          fill="#F28C00"
                        />
                        <rect
                          x="151"
                          y="74"
                          width="28"
                          height="6"
                          rx="2"
                          fill="#D97706"
                        />
                      </svg>
                    ),
                    links: [
                      { label: "Today & This Week", href: "/daily-quiz" },
                      { label: "This Month Quizzes", href: "/daily-quiz" },
                      { label: "By Subject", href: "/daily-quiz" },
                    ],
                  },

                  {
                    href: "/downloads/fa-publication",
                    catKey: "R_AND_M",
                    exams: ["UPSC", "STATE_PCS", "PES"],
                    title:
                      t("mega.resources.faPublication") ||
                      "Final Attempt Publications",
                    desc:
                      locale === "hi"
                        ? "ORBIT पत्रिका, राज्य विशेष व मानक पुस्तकें।"
                        : "ORBIT magazines, state specials & printed books.",
                    accent: "bg-[#FFF6E8] dark:bg-amber-500/10",
                    logoUrl: allPagesList.find(
                      (p) =>
                        p.slug === "downloads/fa-publication" ||
                        p.slug === "fa-publication",
                    )?.logoUrl,
                    icon: (
                      <div className="w-16 h-16 rounded-2xl bg-white dark:bg-slate-900 border border-[var(--card-border)] flex items-center justify-center p-2 shadow-xs">
                        <Image
                          src="/favicon.png"
                          alt="FA Publication"
                          width={48}
                          height={48}
                          className="w-12 h-12 rounded-full object-cover"
                        />
                      </div>
                    ),
                    links: [
                      {
                        label: "ORBIT Current Affairs",
                        href: "/downloads/fa-publication",
                      },
                      {
                        label: "Bihar Special Books",
                        href: "/downloads/fa-publication",
                      },
                      {
                        label: "RRM Booklets",
                        href: "/downloads/fa-publication",
                      },
                    ],
                  },
                ] as Array<{
                  href: string;
                  catKey: string;
                  exams: string[];
                  title: string;
                  desc: string;
                  accent: string;
                  darkHeader?: boolean;
                  logoUrl?: string;
                  icon: React.ReactNode;
                  links: Array<{ label: string; href: string }>;
                }>
              )
                .filter(
                  (card) =>
                    (activeCategory === "ALL" ||
                      card.catKey === activeCategory) &&
                    (activeExam === "ALL" || card.exams.includes(activeExam)),
                )
                .map((card) => (
                  <div
                    key={card.href + card.title}
                    className="group relative bg-[var(--card-bg)] border border-[var(--card-border)] hover:border-[#F28C00] rounded-2xl overflow-hidden flex flex-col justify-between transition-all shadow-xs"
                  >
                    <div
                      className={`relative h-28 ${card.accent} border-b border-[var(--card-border)] flex items-center justify-center overflow-hidden px-3`}
                    >
                      {card.logoUrl ? (
                        <div
                          className={`w-16 h-16 rounded-2xl ${card.darkHeader ? "bg-white/10 border-white/20" : "bg-white dark:bg-slate-900 border-[var(--card-border)]"} border flex items-center justify-center p-2 shadow-xs`}
                        >
                          <img
                            src={card.logoUrl}
                            alt={card.title}
                            className="w-full h-full object-contain"
                          />
                        </div>
                      ) : (
                        card.icon
                      )}
                      <div className="absolute top-2.5 right-2.5">
                        <ShareButton
                          title={card.title}
                          url={card.href}
                          variant="icon"
                        />
                      </div>
                    </div>

                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                      <div className="space-y-1">
                        <h4 className="font-heading font-black text-base text-[var(--text-color)] group-hover:text-[#F28C00] transition-colors">
                          {card.title}
                        </h4>
                        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                          {card.desc}
                        </p>
                      </div>

                      <div className="divide-y divide-[var(--card-border)] border-t border-[var(--card-border)]">
                        {card.links.map((sub) => (
                          <div
                            key={sub.label}
                            className="py-1.5 flex items-center justify-between gap-2"
                          >
                            <Link
                              href={sub.href}
                              className="text-xs font-medium text-[var(--text-color)] hover:text-[#F28C00] truncate flex-1"
                            >
                              {sub.label} →
                            </Link>
                            <ShareButton
                              title={sub.label}
                              url={sub.href}
                              variant="icon"
                            />
                          </div>
                        ))}
                      </div>

                      <Link
                        href={card.href}
                        className="block w-full text-center py-2 rounded-xl border border-[#111] dark:border-white/25 hover:bg-[#111] hover:text-white dark:hover:bg-[#F28C00] dark:hover:text-[#111] text-xs font-extrabold text-[var(--text-color)] transition-colors"
                      >
                        Open
                      </Link>
                    </div>
                  </div>
                ))}

              {/* Custom Created Download Sub-Pages */}
              {customDownloadPages.map((pg: CustomPage) => {
                const cleanSlug = pg.slug.startsWith("downloads/")
                  ? pg.slug
                  : `downloads/${pg.slug}`;
                const logoUrl = pg.logoUrl;
                return (
                  <div
                    key={pg.id}
                    className="group relative bg-[var(--card-bg)] border border-[var(--card-border)] hover:border-[#F28C00] rounded-2xl overflow-hidden flex flex-col justify-between transition-all shadow-xs"
                  >
                    <div className="relative h-28 bg-[#EEF4F8] dark:bg-blue-500/10 border-b border-[var(--card-border)] flex items-center justify-center">
                      <div className="w-14 h-14 rounded-2xl bg-white dark:bg-slate-900 border border-[var(--card-border)] flex items-center justify-center p-2 shadow-xs">
                        {logoUrl ? (
                          <img
                            src={logoUrl}
                            alt={pg.title}
                            className="w-full h-full object-contain"
                          />
                        ) : (
                          <Folder className="w-8 h-8 text-blue-500" />
                        )}
                      </div>
                      <div className="absolute top-2.5 right-2.5">
                        <ShareButton
                          title={pg.title}
                          url={`/${cleanSlug}`}
                          variant="icon"
                        />
                      </div>
                    </div>

                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                      <div className="space-y-1">
                        <h4 className="font-heading font-black text-base text-[var(--text-color)] group-hover:text-[#F28C00] transition-colors">
                          {pg.title}
                        </h4>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {pg.downloadItems?.length || 0} Files Package
                        </p>
                      </div>
                      <Link
                        href={`/${cleanSlug}`}
                        className="block w-full text-center py-2 rounded-xl border border-[#111] dark:border-white/25 hover:bg-[#111] hover:text-white dark:hover:bg-[#F28C00] dark:hover:text-[#111] text-xs font-extrabold text-[var(--text-color)] transition-colors"
                      >
                        Open
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ── 3. Bottom 2-Column Split: Most Downloaded + Free Starter Kit ── */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-4">
          <div className="lg:col-span-7 bg-[var(--card-bg)] border border-[var(--card-border)] rounded-2xl p-6 space-y-3">
            <h2 className="text-xl font-heading font-black text-[var(--text-color)]">
              Most downloaded this month
            </h2>
            <div className="divide-y divide-[var(--card-border)]">
              {(resourcesList.length > 0
                ? [...resourcesList]
                    .sort(
                      (a, b) => (b.downloadCount || 0) - (a.downloadCount || 0),
                    )
                    .slice(0, 5)
                : [
                    {
                      id: "f1",
                      title: "UPPCS Prelims 2026 GS-1 Paper",
                      type: "Interactive Paper",
                      size: "Live",
                      downloadCount: 0,
                      url: "/blog/uppcs-prelims-2026-gs-1-paper",
                    },
                    {
                      id: "f2",
                      title: "UPPCS Prelims 2026 CSAT (GS-2) Paper",
                      type: "Interactive Paper",
                      size: "Live",
                      downloadCount: 0,
                      url: "/blog/uppcs-prelims-2026-csat-paper",
                    },
                    {
                      id: "f3",
                      title: "NCERT Chapter-wise Library",
                      type: "PDF · Hindi + English",
                      size: "Free",
                      downloadCount: 0,
                      url: "/downloads/ncert",
                    },
                    {
                      id: "f4",
                      title: "Rapid Revision Material (RRM)",
                      type: "PDF · Notes",
                      size: "Free",
                      downloadCount: 0,
                      url: "/downloads/rapid-revision",
                    },
                    {
                      id: "f5",
                      title: "Previous Year Question Papers",
                      type: "PDF · Official",
                      size: "Archive",
                      downloadCount: 0,
                      url: "/pyq",
                    },
                  ]
              ).map((item) => {
                const targetUrl = item.url.startsWith("/")
                  ? item.url
                  : resolveUrl(item.url);
                const isInternal = item.url.startsWith("/");
                return (
                  <div
                    key={item.id}
                    className="py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[var(--text-color)] truncate">
                        {item.title}
                      </p>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {item.type}
                        {item.size ? ` · ${item.size}` : ""}
                        {item.downloadCount
                          ? ` · ${item.downloadCount} downloads`
                          : ""}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {isInternal ? (
                        <Link
                          href={targetUrl}
                          className="px-3.5 py-1.5 rounded-lg bg-[#111] hover:bg-slate-800 dark:bg-[#F28C00] dark:text-[#111] text-white text-xs font-bold transition-colors"
                        >
                          Download
                        </Link>
                      ) : (
                        <a
                          href={targetUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3.5 py-1.5 rounded-lg bg-[#111] hover:bg-slate-800 dark:bg-[#F28C00] dark:text-[#111] text-white text-xs font-bold transition-colors"
                        >
                          Download
                        </a>
                      )}
                      <ShareButton
                        title={item.title}
                        url={targetUrl}
                        variant="icon"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-5 bg-[#F28C00] text-[#111] rounded-2xl p-5 flex flex-col justify-between gap-4 shadow-md">
            <div className="rounded-xl bg-[#FFF6E8] p-4 flex items-center justify-center">
              <svg
                viewBox="0 0 240 90"
                className="w-48 h-auto"
                aria-hidden="true"
              >
                <circle cx="75" cy="36" r="14" fill="#1F2937" />
                <path d="M52 82 C52 62 98 62 98 82 Z" fill="#8B1A2B" />
                <circle cx="165" cy="36" r="14" fill="#1F2937" />
                <path d="M142 82 C142 62 188 62 188 82 Z" fill="#111827" />
                <rect
                  x="96"
                  y="18"
                  width="48"
                  height="24"
                  rx="6"
                  fill="#FFFFFF"
                  stroke="#E5E7EB"
                />
                <line
                  x1="104"
                  y1="27"
                  x2="136"
                  y2="27"
                  stroke="#CBD5E1"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
                <line
                  x1="104"
                  y1="34"
                  x2="128"
                  y2="34"
                  stroke="#F28C00"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
              </svg>
            </div>
            <div className="space-y-1.5">
              <h2 className="text-xl font-heading font-black leading-tight">
                Get the Free Starter Kit
              </h2>
              <p className="text-xs sm:text-sm font-medium text-[#111]/90">
                Syllabus PDF + PYQ trend analysis + 30-day plan for your exam,
                on WhatsApp.
              </p>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const msg = starterPhone.trim()
                  ? `Hi Final Attempt, please send me the Free Starter Kit on ${starterPhone.trim()}.`
                  : "Hi Final Attempt, please send me the Free Starter Kit (Syllabus + PYQ Trend + 30-day Plan).";
                window.open(
                  `https://wa.me/919709992093?text=${encodeURIComponent(msg)}`,
                  "_blank",
                  "noopener,noreferrer",
                );
              }}
              className="space-y-1.5"
            >
              <label
                htmlFor="fr-mobile"
                className="block text-xs font-extrabold"
              >
                Mobile number
              </label>
              <div className="flex gap-2">
                <input
                  id="fr-mobile"
                  type="tel"
                  value={starterPhone}
                  onChange={(e) => setStarterPhone(e.target.value)}
                  placeholder="10-digit mobile"
                  className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-white text-slate-900 placeholder-slate-400 text-sm font-medium outline-none"
                />
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-[#111] hover:bg-slate-800 text-white text-xs font-black cursor-pointer transition-colors"
                >
                  Send
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}

/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable @next/next/no-img-element */
'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Search, Download, BookOpen, Eye, Home, ChevronRight, X, Folder, ArrowLeft, FolderOpen } from 'lucide-react';
import { db, CustomPage, DownloadItem } from '@/services/db';
import { useTranslation } from '@/context/LocaleContext';
import PublicationCheckoutModal from './PublicationCheckoutModal';
import ShareButton from './ShareButton';

export default function PublicationsStorefront() {
  const { t } = useTranslation();
  const [pageData, setPageData] = useState<CustomPage | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedLanguage, setSelectedLanguage] = useState<string>('ALL');
  const [activeFolder, setActiveFolder] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [examsList, setExamsList] = useState<any[]>([]);

  // Modals
  const [activeSampleModal, setActiveSampleModal] = useState<{ title: string; samplePdfUrl: string } | null>(null);
  const [activeCheckoutItem, setActiveCheckoutItem] = useState<DownloadItem | null>(null);
  const [activeDetailModal, setActiveDetailModal] = useState<DownloadItem | null>(null);

  const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000';

  useEffect(() => {
    let active = true;
    const fetchInitialData = async () => {
      try {
        const [examData, pubPage1, pubPage2] = await Promise.all([
          db.getExamsHierarchy().catch(() => null),
          db.getCustomPageBySlug('downloads/fa-publication').catch(() => null),
          db.getCustomPageBySlug('fa-publication').catch(() => null),
        ]);
        if (!active) return;

        if (Array.isArray(examData)) {
          setExamsList(examData.filter((e: any) => e.isActive !== false));
        }

        const data = pubPage1 || pubPage2;
        if (data) {
          setPageData(data);
          if (typeof window !== 'undefined' && data.downloadItems?.length) {
            const params = new URLSearchParams(window.location.search);
            const targetId = params.get('book') || params.get('item') || params.get('slug');
            if (targetId) {
              const found = data.downloadItems.find(
                (i: DownloadItem) => i.id === targetId ||
                     i.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') === targetId.toLowerCase()
              );
              if (found) {
                const targetFolder = found.examCategory || found.type;
                if (targetFolder) {
                  setActiveFolder(targetFolder);
                }
                setActiveDetailModal(found);
              }
            }
          }
        }
      } catch (err) {
        console.error('Error loading publications data:', err);
      } finally {
        if (active) setLoading(false);
      }
    };

    fetchInitialData();
    return () => { active = false; };
  }, []);

  const getCategoryLogo = (categoryName: string): string | null => {
    if (!categoryName) return null;
    const catLower = categoryName.toLowerCase();
    
    // Explicit asset link for APSSB
    if (catLower.includes('apssb') || catLower.includes('staff selection board')) {
      return 'https://finalattemptias.com/uploads/images/APSSB.webp';
    }

    if (examsList.length === 0) return null;
    
    // Compare without spaces, hyphens and brackets, so the folder "UPPSC (UP)" finds the exam "UP-PSC"
    const key = (v?: string) => (v || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const catKey = key(categoryName);
    const matchedExam = catKey && examsList.find(ex =>
      [ex.code, ex.slug, ex.name].map(key).some(k => k.length >= 3 && (catKey.includes(k) || k.includes(catKey)))
    );

    if (matchedExam) {
      if (matchedExam.logoUrl) return matchedExam.logoUrl;
      if (matchedExam.logo?.storagePath) {
        const p = matchedExam.logo.storagePath;
        if (p.startsWith('http://') || p.startsWith('https://')) return p;
        return `${BACKEND_URL}/${p.replace(/^\//, '')}`;
      }
    }
    return null;
  };

  const resolveUrl = (url?: string) => {
    if (!url) return '';
    if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:') || url.startsWith('blob:')) return url;
    if (url.startsWith('/api/')) return `${BACKEND_URL}${url}`;
    return `${BACKEND_URL}/${url.replace(/^\//, '')}`;
  };

  const getItemThumb = (item: DownloadItem & { imageUrl?: string; coverImage?: string; cover_image_url?: string }) =>
    resolveUrl(item.thumbnailUrl || item.imageUrl || item.coverImage || item.cover_image_url);

  const downloadItems: DownloadItem[] = pageData?.downloadItems || [];

  // Normalize category names so 'BPSC' and 'BPSC (Bihar)' merge into one single canonical folder
  const normalizeExamFolder = (raw?: string): string => {
    const s = (raw || '').trim();
    const lower = s.toLowerCase();
    if (!s || lower === 'bpsc' || lower.includes('bpsc') || lower === 'bihar' || lower.includes('bihar special')) {
      return 'BPSC';
    }
    if (lower.includes('appsc') || lower.includes('arunachal psc')) {
      return 'Arunachal PSC (APPSC)';
    }
    if (lower.includes('apssb') || lower.includes('staff selection board')) {
      return 'Arunachal Staff Selection Board (APSSB)';
    }
    // "UPPSC", "UP-PSC", "UPPCS" and "UPPSC (UP)" are one exam folder
    if (/^up[\s-]*p[sc]{2}\b|uttar pradesh/i.test(s)) {
      return 'UPPSC (UP)';
    }
    return s;
  };

  // Default Folders with Explicit Priority Ranking
  const FOLDER_RANK: Record<string, number> = {
    'BPSC': 1,
    'Arunachal PSC (APPSC)': 2,
    'APPSC': 2,
    'Arunachal Staff Selection Board (APSSB)': 3,
    'APSSB': 3
  };

  const defaultFolders = ['BPSC', 'Arunachal PSC (APPSC)', 'Arunachal Staff Selection Board (APSSB)'];

  // All Folders derived from Database + Defaults sorted with BPSC first (duplicates unified)
  const allFolders = Array.from(new Set([
    ...defaultFolders,
    ...downloadItems.map(i => normalizeExamFolder(i.examCategory || i.type))
  ])).filter(Boolean).sort((a, b) => {
    const rankA = FOLDER_RANK[a] || 99;
    const rankB = FOLDER_RANK[b] || 99;
    if (rankA !== rankB) return rankA - rankB;
    return a.localeCompare(b);
  });

  // Group items by Folder
  const folderVaults = allFolders.map(folderName => {
    const items = downloadItems.filter(item => {
      const cat = normalizeExamFolder(item.examCategory || item.type);
      return cat.toLowerCase() === folderName.toLowerCase();
    });
    return {
      folderName,
      items
    };
  });

  // Filter items inside opened folder
  const currentFolderItems = activeFolder
    ? downloadItems.filter(item => {
        const cat = normalizeExamFolder(item.examCategory || item.type);
        const matchesFolder = cat.toLowerCase() === activeFolder.toLowerCase();
        
        if (!matchesFolder) return false;

        // Language Filter
        if (selectedLanguage === 'English') {
          if (item.language && item.language !== 'English' && item.language !== 'Bilingual') return false;
        } else if (selectedLanguage === 'Hindi') {
          if (item.language && item.language !== 'Hindi' && item.language !== 'Bilingual') return false;
        }

        // Search Filter
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          return item.title.toLowerCase().includes(q) || (item.description || '').toLowerCase().includes(q);
        }

        return true;
      })
    : [];

  return (
    <div className="max-w-8xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10 min-h-screen font-body">
      
      {/* Breadcrumbs */}
      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-semibold">
        <Link href="/" className="hover:text-amber-600 flex items-center gap-1">
          <Home className="w-3.5 h-3.5" />
          <span>{t('nav.home', 'Home')}</span>
        </Link>
        <ChevronRight className="w-3.5 h-3.5 text-slate-350" />
        <Link href="/downloads" className="hover:text-amber-600">
          <span>{t('nav.downloads', 'Downloads Hub')}</span>
        </Link>
        <ChevronRight className="w-3.5 h-3.5 text-slate-350" />
        <button onClick={() => setActiveFolder(null)} className="hover:text-amber-600 cursor-pointer">
          <span>Final Attempt Publication</span>
        </button>
        {activeFolder && (
          <>
            <ChevronRight className="w-3.5 h-3.5 text-slate-350" />
            <span className="text-amber-600 dark:text-amber-400 font-bold">{activeFolder} Folder</span>
          </>
        )}
      </div>

      {/* Directory Title & Page Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-4 border-b border-slate-200 dark:border-white/10">
        <div>
          <h1 className="text-3xl sm:text-4xl font-heading font-black text-slate-900 dark:text-white tracking-tight">
            {activeFolder ? `${activeFolder} Books Vault` : 'Final Attempt Publication'}
          </h1>
          {/* <p className="text-slate-500 dark:text-slate-400 text-xs sm:text-sm mt-1">
            {activeFolder
              ? `Browse official ${activeFolder} textbooks, Bihar special handbooks, yearbooks and model answer compilations.`
              : t('checkout.subtitle')}
          </p> */}
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <ShareButton
            title={activeFolder ? `${activeFolder} Books Vault | Final Attempt Publication` : 'Final Attempt Publication Books Vault'}
            text="Explore official Final Attempt books, study material, and publications for civil services exams."
            url="/downloads/fa-publication"
            variant="compact"
          />

          <Link
            href="/track-order"
            className="flex items-center gap-2 bg-amber-500 hover:bg-amber-400 text-slate-950 px-4 py-2.5 rounded-2xl text-xs font-black transition-all shadow-md"
          >
            <span>Track My Order</span>
          </Link>

          <div className="flex items-center gap-3 bg-amber-500/10 border border-amber-500/20 px-4 py-2.5 rounded-2xl">
            <BookOpen className="w-5 h-5 text-amber-600" />
            <div>
              <span className="text-xs font-black text-slate-900 dark:text-white block">{downloadItems.length} Total Publication</span>
              <span className="text-[10px] text-slate-500 font-bold uppercase">{allFolders.length} Exam Folders</span>
            </div>
          </div>
        </div>
      </div>

      {/* ══════════════════════════════════════════════════════════════════════
          DIRECTORY VIEW 1: EXAM FOLDER CARDS (When activeFolder is null)
      ══════════════════════════════════════════════════════════════════════ */}
      {!activeFolder ? (
        <div className="space-y-8">
          
          <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-white/10">
            <div>
              <h2 className="font-heading font-black text-xl text-slate-900 dark:text-white">
                Exam Category Folders ({allFolders.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Click on any exam folder to view its dedicated book catalogue &amp; sample PDFs.
              </p>
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-52 bg-slate-100 dark:bg-white/[0.02] border border-slate-200 dark:border-white/10 rounded-3xl animate-pulse" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
              {folderVaults.map(({ folderName, items }) => {
                const examLogo = getCategoryLogo(folderName);

                return (
                  <div
                    key={folderName}
                    onClick={() => setActiveFolder(folderName)}
                    className="group bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-white/10 hover:border-blue-500/50 dark:hover:border-blue-500/50 p-6 rounded-3xl space-y-5 shadow-sm hover:shadow-xl transition-all duration-300 cursor-pointer flex flex-col justify-between relative overflow-hidden group-hover:-translate-y-1"
                  >
                    <div className="space-y-4 relative">
                      
                      {/* Top Bar with Logo & Count */}
                      <div className="flex items-center justify-between">
                        <div className="w-16 h-16 rounded-2xl bg-white border border-slate-200 dark:border-slate-700 flex items-center justify-center font-black text-sm shadow-sm p-1 shrink-0 group-hover:scale-105 transition-transform overflow-hidden">
                          {examLogo ? (
                            <img src={examLogo} alt={folderName} className="w-full h-full object-contain scale-110" />
                          ) : (
                            <div className="w-full h-full rounded-xl bg-blue-600 text-white flex items-center justify-center">
                              <Folder className="w-7 h-7" />
                            </div>
                          )}
                        </div>

                        <span className="text-[10px] font-black uppercase tracking-wider bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/20 px-3 py-1 rounded-xl flex items-center gap-1.5">
                          <BookOpen className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                          <span>{items.length} {items.length === 1 ? 'Book' : 'Books'}</span>
                        </span>
                      </div>

                      {/* Folder Info */}
                      <div>
                        <h3 className="font-heading font-black text-xl text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors leading-tight">
                          {folderName}
                        </h3>
                        {/* <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed line-clamp-2 font-medium">
                          Dedicated folder for {folderName} textbooks, handbooks, yearbooks &amp; model answers.
                        </p> */}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-100 dark:border-white/[0.08] flex items-center justify-between">
                      <span className="text-xs font-black text-blue-600 dark:text-blue-400 group-hover:translate-x-1 transition-transform inline-flex items-center gap-1.5">
                        <FolderOpen className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                        <span>Open &rarr;</span>
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

        </div>
      ) : (
        /* ══════════════════════════════════════════════════════════════════════
            DIRECTORY VIEW 2: INSIDE OPENED EXAM FOLDER VIEW
        ══════════════════════════════════════════════════════════════════════ */
        <div className="space-y-8 animate-fade-in">
          
          {/* Opened Folder Header Control Bar */}
          <div className="p-6 bg-white dark:bg-slate-900/60 rounded-3xl border border-slate-200 dark:border-white/[0.08] shadow-xs flex flex-col md:flex-row gap-4 items-center justify-between">
            
            <div className="flex items-center gap-3 w-full md:w-auto">
              <button
                onClick={() => setActiveFolder(null)}
                className="px-3.5 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-white text-xs font-black rounded-xl flex items-center gap-1.5 transition-all cursor-pointer border border-slate-200 dark:border-white/10 shrink-0"
              >
                <ArrowLeft className="w-4 h-4 text-amber-600" />
                <span>{t('common.back', 'Back to All Folders')}</span>
              </button>

              <div className="h-6 w-px bg-slate-200 dark:bg-slate-700 hidden sm:block" />

              {/* Quick Folder Switcher Pills */}
              <div className="flex items-center gap-1 overflow-x-auto py-1">
                {allFolders.map(fName => (
                  <button
                    key={fName}
                    onClick={() => setActiveFolder(fName)}
                    className={`px-3 py-1.5 text-xs font-bold rounded-xl whitespace-nowrap transition-all ${activeFolder === fName ? 'bg-[#0f172a] text-white dark:bg-white dark:text-slate-900 shadow-sm' : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'}`}
                  >
                    📁 {fName}
                  </button>
                ))}
              </div>
            </div>

            {/* Language & Search Bar */}
            <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
              
              {/* Language Selector */}
              <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800/80 p-1 rounded-2xl border border-slate-200 dark:border-white/10">
                <button
                  onClick={() => setSelectedLanguage('ALL')}
                  className={`px-3 py-1.5 text-xs font-bold rounded-xl transition-all ${selectedLanguage === 'ALL' ? 'bg-[#0f172a] text-white dark:bg-white dark:text-slate-900 shadow-sm' : 'text-slate-600 dark:text-slate-300'}`}
                >
                  All
                </button>
                <button
                  onClick={() => setSelectedLanguage('English')}
                  className={`px-3 py-1.5 text-xs font-bold rounded-xl transition-all ${selectedLanguage === 'English' ? 'bg-[#0f172a] text-white dark:bg-white dark:text-slate-900 shadow-sm' : 'text-slate-600 dark:text-slate-300'}`}
                >
                  English
                </button>
                <button
                  onClick={() => setSelectedLanguage('Hindi')}
                  className={`px-3 py-1.5 text-xs font-bold rounded-xl transition-all ${selectedLanguage === 'Hindi' ? 'bg-[#0f172a] text-white dark:bg-white dark:text-slate-900 shadow-sm' : 'text-slate-600 dark:text-slate-300'}`}
                >
                  Hindi
                </button>
              </div>

              {/* Search */}
              <div className="relative w-full md:w-64">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  placeholder={t('downloads.searchPlaceholder', `Search in ${activeFolder}...`)}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/[0.06] rounded-2xl outline-none text-slate-900 dark:text-white font-medium"
                />
              </div>

            </div>

          </div>

          {/* Folder Books Catalogue Grid */}
          {currentFolderItems.length === 0 ? (
            <div className="text-center py-20 bg-white dark:bg-slate-900/20 border border-slate-200 dark:border-white/10 rounded-3xl max-w-md mx-auto space-y-4 shadow-sm">
              <FolderOpen className="w-12 h-12 text-slate-400 mx-auto" />
              <h3 className="font-heading font-black text-base text-slate-950 dark:text-white">No Books in {activeFolder} Folder</h3>
              <p className="text-xs text-slate-500">New books and publication materials for {activeFolder} will be added here shortly.</p>
              <button
                onClick={() => setActiveFolder(null)}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold rounded-xl"
              >
                {t('common.back', 'View Other Folders')}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
              {currentFolderItems.map(item => {
                const hasDiscount = item.price && item.discountedPrice && item.price > item.discountedPrice;
                const discountPct = hasDiscount ? Math.round(((item.price! - item.discountedPrice!) / item.price!) * 100) : 0;
                const isFree = !item.price && !item.discountedPrice;

                return (
                  <div key={item.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-3xl p-5 space-y-4 shadow-xs hover:shadow-xl transition-all duration-300 flex flex-col justify-between group relative overflow-hidden">
                    
                    {/* Book Cover Thumbnail */}
                    <div className="relative w-full aspect-[3/4] bg-slate-100 dark:bg-slate-800 rounded-2xl overflow-hidden border border-slate-200 dark:border-white/10 flex items-center justify-center">
                      {getItemThumb(item) ? (
                        <img src={getItemThumb(item)} alt={item.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                      ) : (
                        <div className="p-6 text-center space-y-2">
                          <BookOpen className="w-10 h-10 text-amber-600 mx-auto" />
                          <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">Final Attempt</span>
                        </div>
                      )}

                      {/* Discount Badge */}
                      {hasDiscount && discountPct > 0 && (
                        <span className="absolute top-3 left-3 bg-emerald-500 text-slate-950 font-black text-[10px] uppercase tracking-wider px-2.5 py-1 rounded-xl shadow-md border border-emerald-400">
                          {discountPct}% OFF
                        </span>
                      )}

                      {/* Language Badge */}
                      <span className="absolute top-3 right-3 bg-slate-950/80 backdrop-blur-md text-white font-bold text-[10px] px-2.5 py-1 rounded-xl border border-white/20">
                        {item.language === 'Hindi' ? 'Hindi' : item.language === 'Bilingual' ? 'Bilingual' : 'English'}
                      </span>
                    </div>

                    {/* Content Details */}
                    <div className="space-y-2 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[9px] font-black uppercase text-slate-600 dark:text-slate-300 bg-slate-500/10 px-2 py-0.5 rounded-md border border-slate-500/20">
                          {item.examCategory || item.type || activeFolder}
                        </span>
                        {item.editionYear && (
                          <span className="text-[9px] font-bold text-slate-400">
                            {item.editionYear}
                          </span>
                        )}
                      </div>

                      <h3
                        onClick={() => setActiveDetailModal(item)}
                        className="font-heading font-black text-base text-slate-900 dark:text-white leading-snug cursor-pointer hover:text-amber-600 dark:hover:text-amber-400 transition-colors"
                      >
                        {item.slug && pageData?.slug ? <Link href={`/${pageData.slug.startsWith('downloads/') ? '' : 'downloads/'}${pageData.slug}/${item.slug}`} onClick={e => e.stopPropagation()} className="hover:underline">{item.title}</Link> : item.title}
                      </h3>

                      {item.description && (
                        <div className="space-y-1.5">
                          <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-4 leading-relaxed font-medium whitespace-pre-line">
                            {item.description}
                          </p>
                          <button
                            type="button"
                            onClick={() => setActiveDetailModal(item)}
                            className="text-[11px] font-black text-amber-600 dark:text-amber-400 hover:underline cursor-pointer inline-flex items-center gap-1 mt-1"
                          >
                            <span>📖 Read Full Synopsis &amp; Features</span>
                            <span>→</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Price & Actions Block */}
                    <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-white/10">
                      
                      {/* Price Display */}
                      <div className="flex items-baseline justify-between">
                        {isFree ? (
                          <span className="px-3 py-1 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-black text-xs uppercase tracking-wider border border-emerald-500/20">
                            FREE
                          </span>
                        ) : (
                          <div className="flex items-baseline gap-2">
                            <span className="text-lg font-black text-slate-900 dark:text-white">
                              ₹{item.discountedPrice || item.price}
                            </span>
                            {hasDiscount && (
                              <span className="text-xs font-bold text-slate-400 line-through">
                                ₹{item.price}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Action Buttons */}
                      <div className="flex items-center gap-2">
                        <ShareButton
                          title={item.title}
                          text={`Check out ${item.title} on Final Attempt Publications!`}
                          url={`/downloads/fa-publication?book=${item.id}`}
                          variant="icon"
                        />
                        {item.samplePdfUrl && item.samplePdfUrl.trim() !== '' && (
                          <button
                            onClick={() => setActiveSampleModal({ title: item.title, samplePdfUrl: item.samplePdfUrl! })}
                            className="flex-1 py-2.5 px-3 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-white text-xs font-black rounded-xl flex items-center justify-center gap-1.5 transition-all cursor-pointer border border-slate-200 dark:border-white/10"
                          >
                            <Eye className="w-3.5 h-3.5 text-amber-600" />
                            <span>{t('downloads.viewPDF', 'Read Sample')}</span>
                          </button>
                        )}

                        {isFree ? (
                          item.url && (
                            <a
                              href={resolveUrl(item.url)}
                              download
                              target="_blank"
                              rel="noreferrer"
                              className="flex-1 py-2.5 px-3 bg-emerald-500 hover:bg-emerald-600 text-slate-950 text-xs font-black rounded-xl flex items-center justify-center gap-1.5 shadow-md transition-all text-center"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>{t('downloads.downloadPDF', 'Download PDF')}</span>
                            </a>
                          )
                        ) : (
                          <button
                            onClick={() => setActiveCheckoutItem(item)}
                            className="flex-1 py-2.5 px-3 bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-black rounded-xl flex items-center justify-center gap-1.5 shadow-md transition-all text-center cursor-pointer"
                          >
                            <BookOpen className="w-3.5 h-3.5" />
                            <span>{t('checkout.buyNow', 'Buy Now')}</span>
                          </button>
                        )}
                      </div>

                    </div>

                  </div>
                );
              })}
            </div>
          )}

        </div>
      )}

      {/* POPUP MODAL: SAMPLE PDF READER MODAL */}
      {activeSampleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/80 backdrop-blur-md animate-fade-in">
          <div className="w-full max-w-5xl bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-white/10 shadow-2xl flex flex-col h-[90vh] overflow-hidden">
            <div className="p-4 sm:p-5 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-white/10 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 max-w-xl">
                <Eye className="w-5 h-5 text-amber-600 shrink-0" />
                <h3 className="font-heading font-black text-sm sm:text-base text-slate-900 dark:text-white truncate">
                  Sample Preview: {activeSampleModal.title}
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={resolveUrl(activeSampleModal.samplePdfUrl)}
                  download
                  target="_blank"
                  rel="noreferrer"
                  className="px-3.5 py-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs rounded-xl flex items-center gap-1.5 shadow-sm transition-all"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t('downloads.download', 'Download Sample')}</span>
                </a>
                <button type="button" aria-label="Close"
                  onClick={() => setActiveSampleModal(null)}
                  className="p-2 text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-slate-900 p-2 overflow-hidden">
              <iframe
                src={resolveUrl(activeSampleModal.samplePdfUrl)}
                className="w-full h-full rounded-2xl border-0"
                title={`Sample PDF Preview - ${activeSampleModal.title}`}
              />
            </div>
          </div>
        </div>
      )}

      {/* POPUP MODAL: PUBLICATION CHECKOUT MODAL */}
      {activeCheckoutItem && (
        <PublicationCheckoutModal
          item={activeCheckoutItem}
          onClose={() => setActiveCheckoutItem(null)}
        />
      )}

      {/* POPUP MODAL: FULL BOOK DETAILS & OVERVIEW MODAL */}
      {activeDetailModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-950/80 backdrop-blur-md animate-fade-in">
          <div className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-white/10 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            {/* Modal Header */}
            <div className="p-5 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-white/10 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                <h3 className="font-heading font-black text-base text-slate-900 dark:text-white">
                  Publication Overview &amp; Details
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <ShareButton
                  title={activeDetailModal.title}
                  text={`Check out ${activeDetailModal.title} on Final Attempt Publications!`}
                  url={`/downloads/fa-publication?book=${activeDetailModal.id}`}
                  variant="compact"
                />
                <button type="button" aria-label="Close"
                  onClick={() => setActiveDetailModal(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Modal Content Body */}
            <div className="p-6 overflow-y-auto space-y-6 flex-1 styled-scrollbar">
              <div className="flex flex-col sm:flex-row gap-5 items-start">
                {/* Thumbnail */}
                <div className="w-36 h-48 sm:w-40 sm:h-56 bg-slate-100 dark:bg-slate-800 rounded-2xl overflow-hidden border border-slate-200 dark:border-white/10 shrink-0 shadow-md flex items-center justify-center">
                  {getItemThumb(activeDetailModal) ? (
                    <img src={getItemThumb(activeDetailModal)} alt={activeDetailModal.title} className="w-full h-full object-cover" />
                  ) : (
                    <BookOpen className="w-12 h-12 text-amber-600" />
                  )}
                </div>

                {/* Info */}
                <div className="space-y-3 min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] font-black uppercase text-slate-600 dark:text-slate-300 bg-slate-500/10 px-2.5 py-1 rounded-lg border border-slate-500/20">
                      {activeDetailModal.examCategory || activeDetailModal.type || 'BPSC'}
                    </span>
                    {activeDetailModal.editionYear && (
                      <span className="text-xs font-bold text-slate-500">
                        {activeDetailModal.editionYear} Edition
                      </span>
                    )}
                    <span className="text-xs font-bold text-slate-500">
                      {activeDetailModal.language === 'Hindi' ? 'Hindi' : activeDetailModal.language === 'Bilingual' ? 'Bilingual' : 'English'}
                    </span>
                  </div>

                  <h2 className="font-heading font-black text-xl text-slate-900 dark:text-white leading-snug">
                    {activeDetailModal.title}
                  </h2>

                  <div className="flex items-baseline gap-2 pt-1">
                    {!activeDetailModal.price && !activeDetailModal.discountedPrice ? (
                      <span className="text-lg font-black text-emerald-600 dark:text-emerald-400 uppercase">FREE</span>
                    ) : (
                      <>
                        <span className="text-2xl font-black text-slate-900 dark:text-white">
                          ₹{activeDetailModal.discountedPrice || activeDetailModal.price}
                        </span>
                        {activeDetailModal.price && activeDetailModal.discountedPrice && activeDetailModal.price > activeDetailModal.discountedPrice && (
                          <span className="text-sm font-bold text-slate-400 line-through">
                            ₹{activeDetailModal.price}
                          </span>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Full Description & Overview Section */}
              <div className="space-y-2 pt-4 border-t border-slate-100 dark:border-white/10">
                <h4 className="font-heading font-black text-xs uppercase tracking-wider text-slate-400">
                  Full Book Synopsis &amp; Description
                </h4>
                <div className="bg-slate-50 dark:bg-slate-800/50 p-4 rounded-2xl border border-slate-200/80 dark:border-white/5">
                  <p className="text-xs sm:text-sm text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-line font-medium">
                    {activeDetailModal.description || 'No detailed synopsis provided.'}
                  </p>
                </div>
              </div>
            </div>

            {/* Modal Actions Footer */}
            <div className="p-4 bg-slate-50 dark:bg-slate-800/80 border-t border-slate-200 dark:border-white/10 flex items-center justify-end gap-3 shrink-0">
              {activeDetailModal.samplePdfUrl && (
                <button
                  onClick={() => {
                    const sampleUrl = activeDetailModal.samplePdfUrl!;
                    const title = activeDetailModal.title;
                    setActiveDetailModal(null);
                    setActiveSampleModal({ title, samplePdfUrl: sampleUrl });
                  }}
                  className="px-4 py-2.5 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-900 dark:text-white text-xs font-black rounded-xl flex items-center gap-1.5 transition-all cursor-pointer"
                >
                  <Eye className="w-4 h-4 text-amber-600" />
                  <span>Read Sample PDF</span>
                </button>
              )}

              {!activeDetailModal.price && !activeDetailModal.discountedPrice ? (
                activeDetailModal.url && (
                  <a
                    href={resolveUrl(activeDetailModal.url)}
                    download
                    target="_blank"
                    rel="noreferrer"
                    className="px-5 py-2.5 bg-emerald-500 hover:bg-emerald-600 text-slate-950 text-xs font-black rounded-xl flex items-center gap-1.5 shadow-md transition-all"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download PDF</span>
                  </a>
                )
              ) : (
                <button
                  onClick={() => {
                    const itemToCheckout = activeDetailModal;
                    setActiveDetailModal(null);
                    setActiveCheckoutItem(itemToCheckout);
                  }}
                  className="px-5 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-black rounded-xl flex items-center gap-1.5 shadow-md transition-all cursor-pointer"
                >
                  <BookOpen className="w-4 h-4" />
                  <span>Buy Book Now</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

/* eslint-disable @next/next/no-img-element */
'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Calendar, ArrowRight, BookOpen, Compass, Globe } from 'lucide-react';
import { db, BlogItem } from '@/services/db';
import { useLocale } from '@/context/LocaleContext';

export default function BlogHindi() {
  const { locale, setLocale } = useLocale();
  const [blogsList, setBlogsList] = useState<BlogItem[]>([]);
  const [loading, setLoading] = useState(true);

  const resolveUrl = (url?: string) => {
    if (!url) return '';
    if (url.startsWith('http://') || url.startsWith('https://')) return url;
    const backendBase = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000';
    return `${backendBase}/${url.replace(/^\//, '')}`;
  };

  useEffect(() => {
    if (locale !== 'hi') {
      setLocale('hi', true);
    }
    const loadBlogs = async () => {
      try {
        db.clearCache();
        const bg = await db.getBlogs();
        // Include Hindi-targeted, bilingual, and Hindi-titled articles
        const filtered = (bg || []).filter((b: BlogItem) => {
          const target = b.publish_target || b.publishTarget || 'both';
          return target === 'both' || target === 'hindi' || b.language === 'hi' || Boolean(b.title_hi && b.title_hi.trim());
        });
        const sorted = [...filtered].sort((a: BlogItem, b: BlogItem) => {
          const timeA = new Date(a.publishDate || a.createdAt || 0).getTime() || 0;
          const timeB = new Date(b.publishDate || b.createdAt || 0).getTime() || 0;
          return timeB - timeA;
        });
        setBlogsList(sorted);
      } catch (err) {
        console.error('Failed loading Hindi blogs:', err);
      } finally {
        setLoading(false);
      }
    };
    loadBlogs();
  }, [locale, setLocale]);

  const stripHtml = (html: string) => {
    if (!html) return '';
    return html.replace(/<[^>]*>?/gm, '');
  };

  const examPaperBlogs = blogsList.filter((b) => Boolean(b.customHtml && b.customHtml.trim()));
  const regularBlogs = blogsList.filter((b) => !(b.customHtml && b.customHtml.trim()));

  return (
    <div className="min-h-screen bg-[var(--bg-color)] py-12 sm:py-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-white/10 pb-6">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 bg-amber-500/10 text-amber-600 dark:text-amber-400 rounded-xl text-xs font-black uppercase tracking-wider mb-2">
              <span>हिन्दी ब्लॉग पोर्टल</span>
            </div>
            <h1 className="text-3xl font-heading font-black text-slate-900 dark:text-white">
              सभी हिंदी लेख एवं सिविल सेवा मार्गदर्शन
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              BPSC एवं राज्य सिविल सेवा परीक्षाओं हेतु विशेष रणनीति, सामयिकी तथा मॉडल उत्तर।
            </p>
          </div>

          <Link
            href="/blog"
            className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-900 dark:text-white font-bold rounded-xl text-xs flex items-center gap-2 border border-slate-200 dark:border-white/10 transition-all"
          >
            <span>Switch to English Blogs</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {/* Quick Access Hub (Syllabus, Strategy, English Blogs) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 sm:gap-4">
          {/* 1. Syllabus */}
          <Link
            href="/syllabus-strategy#syllabus"
            className="group p-4 bg-[var(--card-bg)] border border-[var(--card-border)] hover:border-blue-500/50 rounded-2xl transition-all shadow-xs flex items-center gap-3.5 hover:shadow-md"
          >
            <div className="w-11 h-11 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 flex items-center justify-center shrink-0">
              <BookOpen className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            </div>
            <div className="min-w-0 flex-1">
              <h4 className="font-heading font-extrabold text-sm text-[var(--text-color)] group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors truncate">
                पाठ्यक्रम (Syllabus)
              </h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                परीक्षा पैटर्न, अंक विभाजन एवं सिलेबस PDF
              </p>
            </div>
            <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400 group-hover:translate-x-1 transition-all shrink-0" />
          </Link>

          {/* 2. Strategy */}
          <Link
            href="/syllabus-strategy#strategy"
            className="group p-4 bg-[var(--card-bg)] border border-[var(--card-border)] hover:border-emerald-500/50 rounded-2xl transition-all shadow-xs flex items-center gap-3.5 hover:shadow-md"
          >
            <div className="w-11 h-11 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center justify-center shrink-0">
              <Compass className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div className="min-w-0 flex-1">
              <h4 className="font-heading font-extrabold text-sm text-[var(--text-color)] group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors truncate">
                रणनीति (Strategy)
              </h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                तैयारी रोडमैप, टॉपर्स टिप्स एवं मार्गदर्शन
              </p>
            </div>
            <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 group-hover:translate-x-1 transition-all shrink-0" />
          </Link>

          {/* 3. English Blogs */}
          <Link
            href="/blog"
            className="group p-4 bg-[var(--card-bg)] border border-[var(--card-border)] hover:border-amber-500/50 rounded-2xl transition-all shadow-xs flex items-center gap-3.5 hover:shadow-md"
          >
            <div className="w-11 h-11 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 flex items-center justify-center shrink-0">
              <Globe className="w-5 h-5 text-amber-600 dark:text-amber-400" />
            </div>
            <div className="min-w-0 flex-1">
              <h4 className="font-heading font-extrabold text-sm text-[var(--text-color)] group-hover:text-amber-600 dark:group-hover:text-amber-400 transition-colors truncate">
                English Blogs (मुख्य पोर्टल)
              </h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                All English Articles, Guides & Model Answers
              </p>
            </div>
            <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-amber-600 dark:group-hover:text-amber-400 group-hover:translate-x-1 transition-all shrink-0" />
          </Link>
        </div>

        {/* Featured UPPCS PRELIMS 2026 Papers */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Link
            href="/blog/uppcs-prelims-2026-gs-1-paper"
            className="flex flex-col justify-between group rounded-3xl bg-gradient-to-r from-[#0F172A] via-[#1E3A8A] to-[#0F172A] border border-amber-500/40 p-6 sm:p-7 shadow-lg hover:shadow-xl hover:border-amber-400 transition-all"
          >
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-500 text-slate-950">
                  इंटरैक्टिव पेपर एवं रैंकिंग
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-white/10 text-amber-200 border border-white/15">
                  द्विभाषी • 150 प्रश्न • 2 घंटे
                </span>
              </div>
              <h2 className="text-xl font-heading font-black text-white group-hover:text-amber-300 transition-colors">
                UPPCS PRELIMS 2026 GS-1 PAPER
              </h2>
              <p className="text-xs sm:text-sm text-slate-200">
                1/3 नेगेटिव मार्किंग, विस्तृत व्याख्या, OMR उत्तर-कुंजी और लाइव रैंकिंग (Leaderboard) के साथ UPPCS Prelims 2026 GS-1 Paper ऑनलाइन हल करें।
              </p>
            </div>
            <div className="mt-5">
              <span className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 group-hover:bg-amber-400 text-slate-950 font-black text-xs uppercase tracking-wider shadow-md transition-colors">
                <span>GS-1 पेपर हल करें</span>
                <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </span>
            </div>
          </Link>

          <Link
            href="/blog/uppcs-prelims-2026-csat-paper"
            className="flex flex-col justify-between group rounded-3xl bg-gradient-to-r from-[#0F172A] via-[#065F46] to-[#0F172A] border border-emerald-500/40 p-6 sm:p-7 shadow-lg hover:shadow-xl hover:border-emerald-400 transition-all"
          >
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-400 text-slate-950">
                  इंटरैक्टिव पेपर एवं रैंकिंग
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-white/10 text-emerald-200 border border-white/15">
                  द्विभाषी • 100 प्रश्न • 2 घंटे
                </span>
              </div>
              <h2 className="text-xl font-heading font-black text-white group-hover:text-emerald-300 transition-colors">
                UPPCS PRELIMS 2026 CSAT (GS-2) PAPER
              </h2>
              <p className="text-xs sm:text-sm text-slate-200">
                1/3 नेगेटिव मार्किंग, क्वालिफाइंग स्कोर, विस्तृत व्याख्या और लाइव रैंकिंग (Leaderboard) के साथ UPPCS Prelims 2026 CSAT (GS-2) Paper ऑनलाइन हल करें।
              </p>
            </div>
            <div className="mt-5">
              <span className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-400 group-hover:bg-emerald-300 text-slate-950 font-black text-xs uppercase tracking-wider shadow-md transition-colors">
                <span>CSAT पेपर हल करें</span>
                <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </span>
            </div>
          </Link>

          {examPaperBlogs.map((paper) => {
            const paperTitle = paper.title_hi || paper.title;
            const paperBlurb = paper.blurb_hi || paper.blurb || stripHtml(paper.content_hi || paper.content);
            return (
              <Link
                key={paper.id}
                href={`/blog/${paper.slug || paper.id}?lang=hi`}
                className="flex flex-col justify-between group rounded-3xl bg-gradient-to-r from-[#0F172A] via-[#312E81] to-[#0F172A] border border-indigo-400/40 p-6 sm:p-7 shadow-lg hover:shadow-xl hover:border-indigo-300 transition-all"
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-indigo-400 text-slate-950">
                      इंटरैक्टिव पेपर एवं रैंकिंग
                    </span>
                    {paper.readTime && (
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-white/10 text-indigo-200 border border-white/15">
                        {paper.readTime}
                      </span>
                    )}
                  </div>
                  <h2 className="text-xl font-heading font-black text-white group-hover:text-indigo-300 transition-colors">
                    {paperTitle}
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-200 line-clamp-2">
                    {paperBlurb || 'लाइव टाइमर, विस्तृत व्याख्या और लाइव रैंकिंग (Leaderboard) के साथ यह पेपर ऑनलाइन हल करें।'}
                  </p>
                </div>
                <div className="mt-5">
                  <span className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-400 group-hover:bg-indigo-300 text-slate-950 font-black text-xs uppercase tracking-wider shadow-md transition-colors">
                    <span>पेपर हल करें</span>
                    <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                  </span>
                </div>
              </Link>
            );
          })}
        </div>

        {/* Blogs Grid */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {[1, 2, 3].map(i => (
              <div key={i} className="h-64 bg-slate-100 dark:bg-slate-900/60 rounded-3xl animate-pulse" />
            ))}
          </div>
        ) : regularBlogs.length === 0 ? (
          <div className="bg-gradient-to-br from-orange-500/5 via-slate-50 to-amber-500/5 dark:from-slate-900 dark:via-slate-900/60 dark:to-slate-900 rounded-3xl border border-dashed border-orange-500/30 p-12 text-center space-y-4 max-w-2xl mx-auto shadow-xs">
            <div className="w-16 h-16 rounded-2xl bg-orange-500/10 text-orange-500 border border-orange-500/20 flex items-center justify-center mx-auto">
              <BookOpen className="w-8 h-8 text-orange-500" />
            </div>
            <h3 className="text-xl sm:text-2xl font-heading font-black text-slate-900 dark:text-white">
              कोई हिंदी लेख उपलब्ध नहीं है
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 font-medium leading-relaxed">
              वर्तमान में इस पृष्ठ के लिए कोई विशेष हिंदी लेख प्रकाशित नहीं हुआ है। एडमिन पैनल से <strong>&quot;Publish Destination: Hindi Page Only (/blog-hindi)&quot;</strong> या <strong>&quot;Both Pages&quot;</strong> चुनकर लेख प्रकाशित करें।
            </p>
            <div className="pt-2 flex flex-wrap justify-center gap-3">
              <Link
                href="/blog"
                className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs transition-all shadow-md inline-flex items-center gap-1.5"
              >
                <span>अंग्रेजी लेख देखें (View English Blogs)</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {regularBlogs.map((post) => {
              const displayTitle = post.title_hi || post.title;
              const displayBlurb = post.blurb_hi || post.blurb || stripHtml(post.content_hi || post.content);

              return (
                <Link 
                  key={post.id} 
                  href={`/blog/${post.slug || post.id}?lang=hi`}
                  className="bg-white dark:bg-slate-900/60 rounded-3xl border border-slate-200/80 dark:border-white/10 p-6 flex flex-col justify-between hover:shadow-xl hover:border-amber-500/50 transition-all duration-300 group"
                >
                  <div className="space-y-4">
                    {(post.imageUrl || post.cover_image_url) && (
                      <div className="w-full aspect-[16/9] rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-100 dark:border-white/5 flex items-center justify-center relative">
                        <img
                          src={resolveUrl(post.imageUrl || post.cover_image_url)}
                          alt={displayTitle}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        />
                      </div>
                    )}
                    <div className="flex justify-between items-center text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">
                      <span className="text-amber-500">{post.category}</span>
                      <span className="flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5" />
                        <span>{post.publishDate}</span>
                      </span>
                    </div>
                    <h2 className="font-heading font-extrabold text-base text-slate-900 dark:text-white leading-snug group-hover:text-amber-500 transition-colors line-clamp-2">
                      {displayTitle}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed line-clamp-3">
                      {displayBlurb}
                    </p>
                  </div>

                  <div className="pt-4 border-t border-slate-100 dark:border-white/5 mt-6 flex justify-between items-center text-xs font-bold">
                    <div className="flex items-center gap-2 min-w-0">
                      {post.author_image || post.authorImage ? (
                        <img src={resolveUrl(post.author_image || post.authorImage)} alt={post.author_name || 'Author'} className="w-6 h-6 rounded-full object-cover border border-amber-500/40 shrink-0" />
                      ) : null}
                      <span className="text-slate-400 font-semibold text-[11px] truncate max-w-[130px]">{post.author_name || post.author || 'फ़ाइनल अटेम्प्ट टीम'}</span>
                    </div>
                    <span className="text-amber-500 group-hover:translate-x-1 transition-transform flex items-center gap-1 shrink-0">
                      <span>लेख पढ़ें</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}

      </div>
    </div>
  );
}

/* eslint-disable @next/next/no-img-element */
'use client';

import { useState, useEffect, useRef, useMemo, useSyncExternalStore } from 'react';
import { preload } from 'react-dom';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { testSeriesPath } from '@/utils/testSeriesSlug';
import {
  Users,
  BookOpen,
  ChevronRight,
  CheckCircle,
  FileText,
  GraduationCap,
  Video,
  ExternalLink,
  ArrowRight,
  Layers,
  Calendar,
  Compass,
  TrendingUp,
  ShieldCheck,
  Newspaper,
  Zap,
  Lightbulb,
  FileCheck,
  Target,
  Edit3,
  BarChart2,
  Rocket,
  Flame,
  Download,
  Star
} from 'lucide-react';

import { db, Course, BlogItem, PromoBannerConfig, TestSeriesItem } from '@/services/db';
import { useTranslation } from '@/context/LocaleContext';
import { useTheme } from '@/context/ThemeContext';
import NextImage from 'next/image';
import PromoOverlayModal from '@/components/PromoOverlayModal';
import FreeToolsShowcase from '@/components/home/FreeToolsShowcase';
import { useAutoScroll } from '@/hooks/useAutoScroll';

// Lazy-load below-fold heavy component — deferred until viewport scroll
const FIXED_HERO_BANNER = '/images/home-hero-banner-v2.webp';
const MOBILE_HERO_CACHE_KEY = 'fa-hero-mobile';
const PHONE_QUERY = '(max-width: 639px)';
const subscribePhone = (cb: () => void) => {
  const mq = window.matchMedia(PHONE_QUERY);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
};
const noopSubscribe = () => () => {};
const readCachedMobileHero = () => {
  try { return localStorage.getItem(MOBILE_HERO_CACHE_KEY) || ''; } catch { return ''; }
};
const FIXED_HERO_ALT = 'Final Attempt: Next Generation Platform for Civil Service Exams (UP-PCS, BPSC, Other State PCS). For inquiry call 97099 92093';

const TestimonialCarousel = dynamic(() => import('@/components/TestimonialCarousel'), {
  ssr: false,
  loading: () => <div className="h-40 flex items-center justify-center text-slate-400 text-xs">Loading...</div>
});



export interface YoutubeVideoItem {
  youtubeVideoId: string;
  title: string;
  description?: string;
  publishedAt: string;
}

export interface AnnouncementItem {
  date: string;
  text: string;
  isNew?: boolean;
  link?: string;
  createdAt?: string;
}

// ── YouTube Facade Component ─────────────────────────────────────────────────
// Shows a static thumbnail with play button. Replaces iframe with real embed
// only when the user clicks — eliminates YouTube JS SDK (~500KB) from page load.
function YoutubeFacade({ videoId, title }: { videoId: string; title: string }) {
  const [active, setActive] = useState(false);
  if (active) {
    return (
      <div className="relative aspect-video w-full bg-slate-950">
        <iframe
          src={`https://www.youtube.com/embed/${videoId}?autoplay=1&rel=0`}
          title={title}
          allowFullScreen
          allow="autoplay; encrypted-media"
          className="absolute inset-0 w-full h-full border-0"
        />
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={() => setActive(true)}
      aria-label={`Play video: ${title}`}
      className="relative aspect-video w-full bg-slate-950 overflow-hidden group cursor-pointer block"
    >
      <img
        src={`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`}
        alt={title}
        loading="lazy"
        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
      />
      {/* Play button overlay */}
      <span className="absolute inset-0 flex items-center justify-center">
        <span className="w-14 h-14 rounded-full bg-red-600 group-hover:bg-red-700 flex items-center justify-center shadow-xl transition-all duration-200 group-hover:scale-110">
          <svg viewBox="0 0 24 24" className="w-7 h-7 text-white fill-current ml-1" aria-hidden="true">
            <path d="M8 5v14l11-7z" />
          </svg>
        </span>
      </span>
    </button>
  );
}
// ─────────────────────────────────────────────────────────────────────────────

/** Hero banner lists from the site settings, read on the server so the first HTML can show them. */
export interface InitialHero { heroImageUrl: string; heroMobileImageUrl: string }

/** A banner through the Next image optimizer: a WebP or AVIF of the width the screen needs, not the full upload. */
const optimized = (url: string, w: number) => `/_next/image?url=${encodeURIComponent(url)}&w=${w}&q=75`;
const srcSetOf = (url: string, widths: number[]) =>
  url.startsWith('data:') ? undefined : widths.map(w => `${optimized(url, w)} ${w}w`).join(', ');
const PHONE_WIDTHS = [640, 828, 1080];
const WIDE_WIDTHS = [1080, 1920, 3840];

export default function Home({ initialHero }: { initialHero?: InitialHero }) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const { t, locale } = useTranslation();
  // Real-time dynamic states
  const [heroSettings, setHeroSettings] = useState({
    heroTitle: 'The Next Generation Mentorship & Learning Platform',
    heroSubtitle: 'Empowering aspirants through personalized mentorship, high-quality content, strategic preparation, an innovative AI-powered learning ecosystem and continuous performance tracking - everything designed with one goal: to help make this attempt your final attempt."Let\'s Make Your Attempt Final with FINAL ATTEMPT "',
    tagline: 'Welcome to FINAL ATTEMPT',
    heroImageUrl: initialHero?.heroImageUrl ?? '',
    heroMobileImageUrl: initialHero?.heroMobileImageUrl as string | undefined // undefined until settings load
  });
  const [promoBanner, setPromoBanner] = useState<PromoBannerConfig | null>(null);
  const [liveCourses, setLiveCourses] = useState<Course[]>([]);
  const [latestVideos, setLatestVideos] = useState<YoutubeVideoItem[]>([]);
  const [blogsList, setBlogsList] = useState<BlogItem[]>([]);
  const [expandedBlog, setExpandedBlog] = useState<BlogItem | null>(null);
  const [formSuccess, setFormSuccess] = useState(false);
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [targetExam, setTargetExam] = useState('BPSC Foundation Batch');
  const [activeImageIndex, setActiveImageIndex] = useState(0);

  const resolveUrl = (url?: string) => {
    if (!url) return '';
    if (url.startsWith('http://') || url.startsWith('https://')) return url;
    if (url.startsWith('data:')) return url;

    if (process.env.NEXT_PUBLIC_BACKEND_URL) {
      return `${process.env.NEXT_PUBLIC_BACKEND_URL}/${url.replace(/^\//, '')}`;
    }

    if (typeof window !== 'undefined') {
      const protocol = window.location.protocol;
      const hostname = window.location.hostname;
      if (protocol === 'https:' || (hostname !== 'localhost' && hostname !== '127.0.0.1')) {
        return `/${url.replace(/^\//, '')}`;
      }
      return `http://${hostname}:5000/${url.replace(/^\//, '')}`;
    }
    return `http://127.0.0.1:5000/${url.replace(/^\//, '')}`;
  };

  // The main banner ships with the site (public/images), so it is in the first HTML and shows at once;
  // the banners set in admin (System Controls → hero images) follow it in the slider as they load.
  const heroImages = useMemo(() => {
    const fromAdmin = heroSettings.heroImageUrl
      ? heroSettings.heroImageUrl.split(',').map(img => resolveUrl(img.trim())).filter(Boolean)
      : [];
    return [FIXED_HERO_BANNER, ...fromAdmin.filter(url => !url.endsWith(FIXED_HERO_BANNER))];
  }, [heroSettings.heroImageUrl]);

  // Phones get the phone-shaped banners set in admin (4:3), so their text can be read; the wide
  // banners shrink to a thin strip there. With none set, phones keep the wide banners.
  const isPhone = useSyncExternalStore(subscribePhone, () => window.matchMedia(PHONE_QUERY).matches, () => false);
  // Last visit's phone banners, so a phone does not flash the wide banner while settings load
  const cachedMobileHero = useSyncExternalStore(noopSubscribe, readCachedMobileHero, () => '');
  const mobileHeroImages = useMemo(() => (heroSettings.heroMobileImageUrl ?? cachedMobileHero)
    .split(',').map(img => resolveUrl(img.trim())).filter(Boolean), [heroSettings.heroMobileImageUrl, cachedMobileHero]);
  const hasPhoneBanners = mobileHeroImages.length > 0;
  const usePhoneBanners = isPhone && hasPhoneBanners;
  // Ask for the first banner straight from the HTML head, the phone one or the wide one by screen width
  if (heroImages[0]) {
    preload(heroImages[0], { as: 'image', fetchPriority: 'high', imageSizes: '100vw', imageSrcSet: srcSetOf(heroImages[0], WIDE_WIDTHS), media: hasPhoneBanners ? '(min-width: 640px)' : undefined });
  }
  if (hasPhoneBanners) {
    preload(mobileHeroImages[0], { as: 'image', fetchPriority: 'high', imageSizes: '100vw', imageSrcSet: srcSetOf(mobileHeroImages[0], PHONE_WIDTHS), media: '(max-width: 639px)' });
  }
  const shownHeroImages = usePhoneBanners ? mobileHeroImages : heroImages;
  const shownIndex = shownHeroImages.length ? activeImageIndex % shownHeroImages.length : 0;

  useEffect(() => {
    if (shownHeroImages.length <= 1) return;
    const interval = setInterval(() => {
      setActiveImageIndex((prev) => (prev + 1) % shownHeroImages.length);
    }, 8000);
    return () => clearInterval(interval);
  }, [shownHeroImages.length]);

  // Only the first banner loads with the page; the rest of the slider joins once the page has finished loading
  const [sliderReady, setSliderReady] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const start = () => { timer = setTimeout(() => setSliderReady(true), 2500); };
    if (document.readyState === 'complete') start();
    else window.addEventListener('load', start, { once: true });
    return () => { window.removeEventListener('load', start); if (timer) clearTimeout(timer); };
  }, []);

  const pillarsGridRef = useRef<HTMLDivElement | null>(null);

  // Scroll animation: Grid cards are visible by default
  useEffect(() => {
    const el = pillarsGridRef.current;
    if (!el) return;
    el.classList.add('pillars-visible');
  }, []);

  const [dynamicAnnouncements, setDynamicAnnouncements] = useState<AnnouncementItem[]>([]);

  const [liveCaEditions, setLiveCaEditions] = useState<Record<string, unknown>[]>([]);
  const [liveTestSeries, setLiveTestSeries] = useState<Record<string, unknown>[]>([]);
  const [programTab, setProgramTab] = useState<'courses' | 'tests' | null>(null);
  const homeTestSeries = useMemo(() => (liveTestSeries as unknown as TestSeriesItem[])
    .filter(ts => ts && ts.isPublished !== false && ts.status !== 'archived')
    .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0)), [liveTestSeries]);
  const activeProgramTab = programTab ?? (liveCourses.length === 0 && homeTestSeries.length > 0 ? 'tests' : 'courses');
  const [liveResources, setLiveResources] = useState<Record<string, unknown>[]>([]);

  useEffect(() => {
    const loadLiveData = async () => {
      try {
        const s = await db.getSettings();
        if (s) {
          setHeroSettings(prev => ({
            heroTitle: s.heroTitle || prev.heroTitle,
            heroSubtitle: s.heroSubtitle || prev.heroSubtitle,
            tagline: s.tagline || prev.tagline,
            // An answer without the key (the offline fallback) keeps the banners the server already sent
            heroImageUrl: 'heroImageUrl' in s ? (s.heroImageUrl || '') : prev.heroImageUrl,
            // Only a real server answer carries this key; the offline fallback must not wipe the cached phone banners
            heroMobileImageUrl: 'heroMobileImageUrl' in s ? (s.heroMobileImageUrl || '') : prev.heroMobileImageUrl
          }));
          if ('heroMobileImageUrl' in s) {
            try { localStorage.setItem(MOBILE_HERO_CACHE_KEY, s.heroMobileImageUrl || ''); } catch { /* storage blocked */ }
          }
          const rawPromo = s.promoBanner || (s.featureFlags as Record<string, unknown> | undefined)?.promoBanner;
          if (rawPromo) {
            try {
              const parsedPromo = typeof rawPromo === 'string' ? JSON.parse(rawPromo) : rawPromo;
              setPromoBanner(parsedPromo);
            } catch (err) {
              console.error('Error parsing promoBanner:', err);
            }
          }
          if (s.announcements && Array.isArray(s.announcements) && s.announcements.length > 0) {
            setDynamicAnnouncements(s.announcements.map((a: unknown) => typeof a === 'string' ? { date: 'NOTICE', text: a, isNew: true } : (a as AnnouncementItem)));
          }
        }

        const c = await db.getCourses();
        if (c) {
          setLiveCourses(c);
        }

        const videosData = await db.getYoutubeVideos(3);
        if (videosData && videosData.videos) {
          setLatestVideos(videosData.videos.slice(0, 3) as unknown as YoutubeVideoItem[]);
        }

        const blogs = await db.getBlogSummaries();
        if (blogs && blogs.length > 0) {
          setBlogsList(blogs as unknown as BlogItem[]);
        }

        const caEditions = await db.getRecentCurrentAffairsEditions(8);
        if (caEditions && caEditions.length > 0) {
          setLiveCaEditions(caEditions as unknown as Record<string, unknown>[]);
        }

        const ts = await db.getTestSeries();
        if (ts && ts.length > 0) {
          setLiveTestSeries(ts as unknown as Record<string, unknown>[]);
        }

        const resData = await db.getResources();
        if (resData && resData.length > 0) {
          setLiveResources(resData as unknown as Record<string, unknown>[]);
        }
      } catch (err) {
        console.error('Failed loading homepage live data:', err);
      }
    };
    loadLiveData();
  }, [locale]);

  // Taken once per page load, so the NEW badge does not flicker between renders
  const [pageLoadedAt] = useState(() => Date.now());

  // WHAT'S NEW feed from all website update sources, latest on top
  const whatsNewFeed = useMemo(() => {
    const feed: Array<{ source: string; date: string; text: string; link: string; isNew: boolean; isExternal: boolean; timestamp: number }> = [];

    const getTS = (obj: Record<string, unknown> | null | undefined): number => {
      if (!obj) return 0;
      const raw = (obj.createdAt || obj.publishedAt || obj.updatedAt || obj.date || obj.publishDate) as string | undefined;
      if (!raw) return 0;
      const parsed = new Date(raw).getTime();
      return isNaN(parsed) ? 0 : parsed;
    };

    // 1. New Daily Current Affairs
    if (Array.isArray(liveCaEditions)) {
      liveCaEditions.forEach((ed: Record<string, unknown>) => {
        const articles = ed.articles as Array<{ title?: string; title_hi?: string; publish_target?: string }> | undefined;
        const edTarget = (ed.publish_target || 'both') as string;
        const isHindi = edTarget === 'hindi' || (articles && articles.length > 0 && articles[0]?.publish_target === 'hindi') || locale === 'hi';
        
        const firstArt = articles && articles.length > 0 ? articles[0] : null;
        const articleTitle = firstArt ? (isHindi ? (firstArt.title_hi || firstArt.title) : firstArt.title) : null;
        const pubDate = ed.publishDate as string | undefined;

        const caLink = isHindi
          ? '/current-affairs-hindi'
          : (pubDate ? `/current-affairs/daily?date=${pubDate}` : '/current-affairs/daily');

        feed.push({
          source: 'ca',
          date: isHindi ? 'हिन्दी सामयिकी' : 'DAILY CA',
          text: articleTitle 
            ? (isHindi ? `करेंट अफेयर्स अपडेट: ${articleTitle}` : `Current Affairs Update: ${articleTitle}`)
            : (isHindi ? `दैनिक समसामयिकी संस्करण (${pubDate || 'नवीनतम'})` : `Current Affairs Edition (${pubDate || 'Latest'})`),
          link: caLink,
          isNew: true,
          isExternal: false,
          timestamp: getTS(ed) || (pubDate ? new Date(pubDate).getTime() : 0),
        });
      });
    }

    // 2. Published Blog & Strategy Articles
    if (Array.isArray(blogsList)) {
      blogsList.forEach((blog: BlogItem) => {
        const bTarget = ((blog as { publish_target?: string; publishTarget?: string }).publish_target || (blog as { publish_target?: string; publishTarget?: string }).publishTarget || 'both') as string;
        const isHindiBlog = bTarget === 'hindi' || locale === 'hi';
        const blogTitle = isHindiBlog ? (blog.title_hi || blog.title) : blog.title;
        const blogLink = bTarget === 'hindi'
          ? `/blog-hindi`
          : `/blog/${blog.slug || blog.id}`;

        feed.push({
          source: 'blog',
          date: (blog.category || (isHindiBlog ? 'लेख' : 'ARTICLE')).toUpperCase(),
          text: blogTitle,
          link: blogLink,
          isNew: true,
          isExternal: false,
          timestamp: getTS(blog as unknown as Record<string, unknown>),
        });
      });
    }

    // 3. Courses / New Batches
    if (Array.isArray(liveCourses)) {
      liveCourses.forEach((c: Course) => {
        feed.push({
          source: 'course',
          date: 'NEW BATCH',
          text: `${c.title} — Admissions Open`,
          link: `/courses/${c.slug || c.id}`,
          isNew: true,
          isExternal: false,
          timestamp: getTS(c as unknown as Record<string, unknown>),
        });
      });
    }

    // 4. Test Series Releases
    if (Array.isArray(liveTestSeries)) {
      liveTestSeries.forEach((ts: Record<string, unknown>) => {
        feed.push({
          source: 'test-series',
          date: 'TEST SERIES',
          text: `${ts.title} Released`,
          link: `/test-series`,
          isNew: true,
          isExternal: false,
          timestamp: getTS(ts),
        });
      });
    }

    // 5. Downloads / Study Materials (Latest 3)
    if (Array.isArray(liveResources)) {
      liveResources.slice(0, 3).forEach((res: Record<string, unknown>) => {
        const fileUrl = res.file_url as string | undefined;
        feed.push({
          source: 'material',
          date: 'STUDY MATERIAL',
          text: `${res.title} — Free Material`,
          link: fileUrl || '/downloads',
          isNew: true,
          isExternal: Boolean(fileUrl && fileUrl.startsWith('http')),
          timestamp: getTS(res),
        });
      });
    }

    dynamicAnnouncements.forEach((ann: AnnouncementItem, idx: number) => {
      feed.push({
        source: 'notice',
        date: ann.date || 'NOTICE',
        text: ann.text,
        link: ann.link || '',
        isNew: ann.isNew ?? false,
        isExternal: Boolean(ann.link && (ann.link.startsWith('http://') || ann.link.startsWith('https://'))),
        timestamp: getTS(ann as unknown as Record<string, unknown>) || (1786800000000 - (idx + 1) * 3600000),
      });
    });

    // Latest first, a few from each source so daily current affairs do not fill the whole board
    const perSource: Record<string, number> = { ca: 5, blog: 5, course: 5, 'test-series': 5, material: 3, notice: 10 };
    const taken: Record<string, number> = {};
    const weekAgo = pageLoadedAt - 7 * 24 * 60 * 60 * 1000;
    return feed
      .sort((a, b) => b.timestamp - a.timestamp)
      .filter(item => {
        taken[item.source] = (taken[item.source] || 0) + 1;
        return taken[item.source] <= (perSource[item.source] ?? 5);
      })
      .slice(0, 24)
      // Admin notices keep their own NEW flag; everything else is NEW for a week
      .map(item => (item.source === 'notice' ? item : { ...item, isNew: item.timestamp > weekAgo }));
  }, [liveCaEditions, blogsList, liveCourses, liveTestSeries, liveResources, dynamicAnnouncements, locale, pageLoadedAt]);
  const whatsNewBoxRef = useRef<HTMLDivElement | null>(null);
  const whatsNewLoopRef = useRef<HTMLDivElement | null>(null);
  // With the list drawn twice, even a few items fill the board and loop smoothly
  const whatsNewTicker = whatsNewFeed.length >= 3;
  useAutoScroll(whatsNewBoxRef, whatsNewLoopRef, { enabled: whatsNewTicker });

  const handleSubmitLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !mobile) return;
    await db.createLead(name, mobile, targetExam);
    setFormSuccess(true);
    setTimeout(() => {
      setName('');
      setMobile('');
      setFormSuccess(false);
    }, 4000);
  };




  return (
    <div className="w-full flex flex-col min-h-screen bg-[var(--bg-color)]">

      {/* 1. HERO BANNER SLIDER (FULL BLEED EDGE-TO-EDGE NO MARGINS) */}
      <section className="relative w-full overflow-hidden bg-[var(--bg-color)]">
        {shownHeroImages.length > 0 && (
          // Phone or wide banner is chosen by CSS and <picture>, not by script, so the first HTML already has the right shape
          <div className={`relative w-full ${hasPhoneBanners ? 'aspect-[4/3] sm:aspect-[3840/1326]' : 'aspect-[3840/1326]'} overflow-hidden bg-slate-950 shadow-md`}>
            {/* Shimmer Placeholder Skeleton */}
            <div className="absolute inset-0 bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 animate-pulse pointer-events-none" />

            {shownHeroImages.map((_, idx) => {
              if (idx > 0 && !sliderReady) return null;
              const wide = heroImages[idx % heroImages.length];
              const phone = hasPhoneBanners ? mobileHeroImages[idx % mobileHeroImages.length] : wide;
              return (
                <picture key={`${idx}:${wide}:${phone}`}>
                  {hasPhoneBanners && <source media="(min-width: 640px)" srcSet={srcSetOf(wide, WIDE_WIDTHS)} sizes="100vw" />}
                  <img
                    src={phone}
                    srcSet={srcSetOf(phone, hasPhoneBanners ? PHONE_WIDTHS : WIDE_WIDTHS)}
                    sizes="100vw"
                    alt={idx === 0 && !usePhoneBanners ? FIXED_HERO_ALT : `Hero Banner Slide ${idx + 1}`}
                    fetchPriority={idx === 0 ? "high" : "low"}
                    loading={idx === 0 ? "eager" : "lazy"}
                    decoding={idx === 0 ? "sync" : "async"}
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      // The optimizer could not read it: fall back to the file as uploaded
                      const target = e.currentTarget;
                      if (!target.dataset.retried) {
                        target.dataset.retried = "true";
                        target.parentElement?.querySelectorAll('source').forEach(el => el.remove());
                        target.removeAttribute('srcset');
                        target.src = phone;
                      }
                    }}
                    className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-700 ease-in-out ${
                      idx === shownIndex ? 'opacity-100 z-10' : 'opacity-0 z-0'
                    }`}
                  />
                </picture>
              );
            })}

            {/* Slider Indicator Dots */}
            {shownHeroImages.length > 1 && (
              <div className="absolute inset-x-0 bottom-0 sm:bottom-2 z-20 flex items-center justify-center">
                {shownHeroImages.map((_, idx) => (
                  // A 24px tap area round each small dot
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setActiveImageIndex(idx)}
                    aria-label={`Go to hero slide ${idx + 1}`}
                    className="group/dot min-w-6 h-6 px-[3px] sm:px-1 flex items-center justify-center cursor-pointer"
                  >
                    <span className={`block h-1.5 sm:h-2 rounded-full transition-all ${
                      idx === shownIndex ? 'w-4 sm:w-8 bg-amber-500 shadow-md' : 'w-1.5 sm:w-2 bg-white/70 group-hover/dot:bg-white'
                    }`} />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 2. WELCOME: who we are, the exams we prepare for, and the four ways into the site */}
      <section className="max-w-8xl mx-auto w-full px-3 sm:px-6 lg:px-8 mt-3 sm:mt-8 mb-6 sm:mb-12 relative z-0">
        <div className="relative overflow-hidden rounded-3xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-slate-900 shadow-sm">
          {/* soft brand wash and a thin amber rule on top, echoing the banner above */}
          <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#1E3A8A] via-amber-500 to-[#1E3A8A]" />
          <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-amber-400/10 blur-3xl pointer-events-none" />
          <div className="absolute -bottom-24 -left-24 w-72 h-72 rounded-full bg-blue-700/10 blur-3xl pointer-events-none" />

          <div className="relative grid lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] gap-4 sm:gap-6 lg:gap-10 p-4 sm:p-8 lg:p-10 items-center">
            {/* Left: welcome */}
            <div className="text-center lg:text-left">
              <div className="flex flex-wrap justify-center lg:justify-start gap-1.5 sm:gap-2 mb-3 sm:mb-4">
                {['UP-PCS', 'BPSC', locale === 'hi' ? 'अन्य राज्य PCS' : 'Other State PCS'].map((exam, i) => (
                  <span
                    key={exam}
                    className={`text-[11px] sm:text-xs font-bold px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-full border ${
                      i === 1
                        ? 'bg-amber-400 text-slate-900 border-amber-400'
                        : 'bg-slate-50 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-white/10'
                    }`}
                  >
                    {exam}
                  </span>
                ))}
              </div>

              <h1 className="font-heading text-[1.35rem] sm:text-4xl lg:text-[2.75rem] leading-tight tracking-tight text-slate-900 dark:text-white">
                {locale === 'hi' ? (
                  <>फाइनल एटेम्पट में <span className="text-amber-500">आपका स्वागत है</span></>
                ) : (
                  <>Welcome to <span className="text-[#1E3A8A] dark:text-amber-400">Final</span> <span className="text-amber-500">Attempt</span></>
                )}
              </h1>

              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 mt-2 sm:mt-3 leading-relaxed max-w-xl mx-auto lg:mx-0">
                {t('home.welcomeDesc')}{' '}
                {locale === 'hi'
                  ? 'मार्गदर्शन, गुणवत्तापूर्ण अध्ययन सामग्री, टेस्ट सीरीज़ और दैनिक करेंट अफेयर्स, सब एक जगह।'
                  : 'Mentorship, quality study material, test series and daily current affairs, all in one place.'}
              </p>

              <div className="hidden sm:flex sm:flex-wrap justify-center lg:justify-start gap-3 mt-6 max-w-sm sm:max-w-none mx-auto lg:mx-0">
                <Link
                  href="/courses"
                  className="inline-flex whitespace-nowrap items-center justify-center gap-1.5 px-3 sm:px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-bold shadow-md shadow-amber-500/20 transition-colors"
                >
                  {locale === 'hi' ? 'कोर्स देखें' : 'Explore Courses'}
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  href="/test-series"
                  className="inline-flex whitespace-nowrap items-center justify-center gap-2 px-3 sm:px-5 py-2.5 rounded-xl border border-[#1E3A8A]/30 dark:border-white/15 text-[#1E3A8A] dark:text-white hover:bg-[#1E3A8A]/5 dark:hover:bg-white/5 text-sm font-bold transition-colors"
                >
                  {locale === 'hi' ? 'टेस्ट सीरीज़' : 'Take a Test'}
                </Link>
              </div>
            </div>

            {/* Right: the four ways in */}
            <div className="grid grid-cols-2 gap-2.5 sm:gap-4">
              {[
                { href: '/courses', icon: GraduationCap, en: ['Courses', 'Foundation & batches'], hi: ['कोर्स', 'फाउंडेशन और बैच'], tone: 'bg-blue-50 text-[#1E3A8A] dark:bg-blue-500/10 dark:text-blue-300' },
                { href: '/test-series', icon: FileCheck, en: ['Test Series', 'Prelims & Mains mocks'], hi: ['टेस्ट सीरीज़', 'प्रारंभिक व मुख्य मॉक'], tone: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300' },
                { href: '/current-affairs/daily', icon: Newspaper, en: ['Current Affairs', 'Daily news notes'], hi: ['करेंट अफेयर्स', 'दैनिक समाचार नोट्स'], tone: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300' },
                { href: '/downloads', icon: Download, en: ['Free Resources', 'PYQs, NCERT & PDFs'], hi: ['मुफ़्त सामग्री', 'PYQ, NCERT और PDF'], tone: 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300' },
              ].map(({ href, icon: Icon, en, hi, tone }) => {
                const [label, hint] = locale === 'hi' ? hi : en;
                return (
                  <Link
                    key={href}
                    href={href}
                    className="group flex items-center gap-2.5 sm:gap-3 p-2.5 sm:p-4 rounded-xl sm:rounded-2xl border border-slate-200/80 dark:border-white/10 bg-slate-50/60 dark:bg-slate-800/40 hover:bg-white dark:hover:bg-slate-800 hover:border-amber-400/60 hover:shadow-md transition-all"
                  >
                    <span className={`shrink-0 grid place-items-center w-8 h-8 sm:w-11 sm:h-11 rounded-lg sm:rounded-xl ${tone}`}>
                      <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
                    </span>
                    <span className="min-w-0">
                      <strong className="block text-[13px] sm:text-sm font-bold text-slate-900 dark:text-white leading-snug">{label}</strong>
                      <small className="hidden sm:block text-xs text-slate-500 dark:text-slate-400 leading-snug mt-0.5">{hint}</small>
                    </span>
                    <ChevronRight className="hidden sm:block w-4 h-4 ml-auto shrink-0 text-slate-400 group-hover:text-amber-500 group-hover:translate-x-0.5 transition-all" />
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* 2.5 FREE TOOLS: PYQ Samagra and Orbit360 */}
      <FreeToolsShowcase />

      {/* 3. TWO-COLUMN POPULAR COURSES vs ANNOUNCEMENTS */}
      <section className="max-w-8xl mx-auto w-full px-4 sm:px-6 lg:px-8 pb-12 sm:pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">

          {/* Left Column: Courses & Test Series (tabbed) */}
          <div className="lg:col-span-8 space-y-6">
            <div className="flex flex-wrap justify-between items-end gap-3 border-b border-slate-150 dark:border-white/10 pb-4">
              <div>
                <span className="text-xs font-bold text-[#1E3A8A] dark:text-amber-400 uppercase tracking-widest">
                  {locale === 'hi' ? 'लोकप्रिय प्रोग्राम' : 'Popular Programs'}
                </span>
                <h2 className="text-2xl font-heading font-extrabold text-slate-900 dark:text-white mt-1">
                  {locale === 'hi' ? 'कोर्स और टेस्ट सीरीज देखें' : 'Explore Courses & Test Series'}
                </h2>
              </div>
              <div className="flex items-center gap-3">
                <div role="tablist" aria-label="Program type" className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200/80 dark:border-white/10">
                  {([
                    { key: 'courses', label: locale === 'hi' ? 'कोर्स' : 'Courses', count: liveCourses.length, Icon: GraduationCap },
                    { key: 'tests', label: locale === 'hi' ? 'टेस्ट सीरीज' : 'Test Series', count: homeTestSeries.length, Icon: Layers },
                  ] as const).map(({ key, label, count, Icon }) => {
                    const active = activeProgramTab === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setProgramTab(key)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#1E3A8A] text-white shadow-sm'
                            : 'text-slate-600 dark:text-slate-300 hover:text-[#1E3A8A] dark:hover:text-white'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{label}</span>
                        {count > 0 && (
                          <span className={`text-[10px] px-1.5 rounded-md ${active ? 'bg-white/20' : 'bg-slate-200 dark:bg-white/10'}`}>{count}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
                <Link
                  href={activeProgramTab === 'tests' ? '/test-series' : '/courses'}
                  className="hidden sm:flex text-xs font-bold text-[#1E3A8A] dark:text-blue-300 hover:text-amber-600 transition-colors items-center gap-1 group"
                >
                  <span>{locale === 'hi' ? 'सभी देखें' : 'View All'}</span>
                  <ArrowRight className="w-3.5 h-3.5 transition-transform duration-300 group-hover:translate-x-1" />
                </Link>
              </div>
            </div>

            {activeProgramTab === 'courses' ? (
              liveCourses.length === 0 ? (
                <div className="relative overflow-hidden bg-white dark:bg-[#0F172A] rounded-2xl border border-slate-200/80 dark:border-white/10 p-8 sm:p-10 shadow-sm text-center">
                  <div className="max-w-md mx-auto space-y-4">
                    <div className="inline-flex p-3 rounded-2xl bg-blue-50 dark:bg-blue-900/30 text-[#1E3A8A] dark:text-blue-400 border border-blue-100 dark:border-blue-800/40">
                      <GraduationCap className="w-8 h-8" />
                    </div>
                    <div className="space-y-1.5">
                      <span className="inline-block px-3 py-1 rounded-full text-[11px] font-extrabold uppercase tracking-wider bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800/50">
                        {locale === 'hi' ? 'नए बैच जल्द' : 'New Batches Launching Soon'}
                      </span>
                      <h3 className="text-xl sm:text-2xl font-heading font-bold text-slate-950 dark:text-white">
                        {locale === 'hi' ? '71st BPSC & UPSC नए बैच जल्द आ रहे हैं' : '71st BPSC & UPSC Foundation Batches'}
                      </h3>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-medium leading-relaxed">
                      {locale === 'hi'
                        ? 'नए इंटीग्रेटेड मेंटरशिप प्रोग्राम और आंसर राइटिंग मॉड्यूल फाइनल किए जा रहे हैं।'
                        : 'Comprehensive guided mentorship and GS Mains answer writing programs opening shortly.'}
                    </p>
                    <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
                      {homeTestSeries.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setProgramTab('tests')}
                          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1E3A8A] hover:bg-blue-800 text-white font-bold text-xs transition-all shadow-sm cursor-pointer"
                        >
                          <span>{locale === 'hi' ? 'टेस्ट सीरीज देखें' : 'See Test Series'}</span>
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      )}
                      <a
                        href="#book-session"
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 font-bold text-xs transition-all"
                      >
                        <span>{locale === 'hi' ? 'सूचना पाएं' : 'Get Notified'}</span>
                      </a>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  {liveCourses.slice(0, 4).map((course) => {
                    const thumb = resolveUrl(course.thumbnailUrl || course.bannerUrl);
                    const feeNum = Number(course.discountedPrice ?? course.price ?? course.fee);
                    const feeLabel = !Number.isNaN(feeNum)
                      ? (feeNum === 0 ? (locale === 'hi' ? 'निःशुल्क' : 'Free') : `₹${feeNum.toLocaleString('en-IN')}`)
                      : String(course.fee || '');
                    return (
                      <Link
                        key={course.id}
                        href={`/courses/${course.slug || course.id}`}
                        className="group flex flex-col overflow-hidden bg-white dark:bg-[#0F172A] rounded-2xl border border-slate-200/80 dark:border-white/10 shadow-sm hover:shadow-md hover:border-[#1E3A8A]/30 dark:hover:border-blue-400/30 transition-all"
                      >
                        <div className="relative w-full h-40 bg-slate-100 dark:bg-slate-950 overflow-hidden">
                          {thumb ? (
                            <img
                              src={thumb}
                              alt={course.title}
                              loading="lazy"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                              onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-[#1E3A8A] dark:text-blue-400">
                              <BookOpen className="w-10 h-10 opacity-60" />
                            </div>
                          )}
                          {(course.exam || course.category) && (
                            <span className="absolute top-3 left-3 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wide bg-white/90 dark:bg-slate-900/90 text-[#1E3A8A] dark:text-blue-300">
                              {course.exam || course.category}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-col flex-1 p-4 gap-2">
                          <h3 className="font-heading font-bold text-base text-slate-900 dark:text-white leading-snug line-clamp-2">{course.title}</h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">{course.description}</p>
                          <div className="mt-auto pt-3 border-t border-slate-100 dark:border-white/10 flex justify-between items-center text-xs">
                            <span className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold">{course.duration}</span>
                            <span className="font-bold text-slate-900 dark:text-white inline-flex items-center gap-1">
                              {feeLabel}
                              <ArrowRight className="w-3.5 h-3.5 text-[#1E3A8A] dark:text-blue-300 transition-transform group-hover:translate-x-0.5" />
                            </span>
                          </div>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )
            ) : homeTestSeries.length === 0 ? (
              <div className="bg-white dark:bg-[#0F172A] rounded-2xl border border-slate-200/80 dark:border-white/10 p-8 text-center shadow-sm">
                <Layers className="w-8 h-8 mx-auto text-[#1E3A8A] dark:text-blue-400 mb-3" />
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                  {locale === 'hi' ? 'टेस्ट सीरीज जल्द आ रही है।' : 'Test series are launching soon.'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                {homeTestSeries.slice(0, 4).map((ts) => {
                  const title = locale === 'hi' && ts.title_hi ? ts.title_hi : ts.title;
                  const desc = locale === 'hi' && ts.description_hi ? ts.description_hi : ts.description;
                  const thumb = resolveUrl(ts.thumbnailUrl || ts.bannerUrl);
                  const price = Number(ts.discountedPrice ?? ts.price ?? 0);
                  const isFree = !price;
                  const comingSoon = ts.status === 'coming_soon';
                  return (
                    <Link
                      key={ts.id}
                      href={testSeriesPath(ts.slug || ts.id)}
                      className="group flex flex-col overflow-hidden bg-white dark:bg-[#0F172A] rounded-2xl border border-slate-200/80 dark:border-white/10 shadow-sm hover:shadow-md hover:border-[#1E3A8A]/30 dark:hover:border-blue-400/30 transition-all"
                    >
                      <div className="relative w-full h-40 bg-gradient-to-br from-[#1E3A8A] to-[#0F172A] overflow-hidden">
                        {thumb ? (
                          <img
                            src={thumb}
                            alt={title}
                            loading="lazy"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                            onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center text-white/90 gap-1">
                            <Layers className="w-9 h-9 opacity-80" />
                            <span className="text-[11px] font-bold uppercase tracking-widest opacity-80">{ts.exam}</span>
                          </div>
                        )}
                        <div className="absolute top-3 left-3 flex gap-1.5">
                          {ts.exam && (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wide bg-white/90 dark:bg-slate-900/90 text-[#1E3A8A] dark:text-blue-300">{ts.exam}</span>
                          )}
                          {comingSoon && (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wide bg-amber-100 text-amber-800">{locale === 'hi' ? 'जल्द' : 'Soon'}</span>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-col flex-1 p-4 gap-2">
                        <h3 className="font-heading font-bold text-base text-slate-900 dark:text-white leading-snug line-clamp-2">{title}</h3>
                        {desc && <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">{desc}</p>}
                        <div className="mt-auto pt-3 border-t border-slate-100 dark:border-white/10 flex justify-between items-center text-xs">
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold inline-flex items-center gap-1">
                            <FileText className="w-3.5 h-3.5" />
                            {ts.totalTests || 0} {locale === 'hi' ? 'टेस्ट' : 'Tests'}
                          </span>
                          <span className={`font-bold inline-flex items-center gap-1 ${isFree ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-900 dark:text-white'}`}>
                            {isFree ? (locale === 'hi' ? 'निःशुल्क' : 'Free') : `₹${price.toLocaleString('en-IN')}`}
                            <ArrowRight className="w-3.5 h-3.5 text-[#1E3A8A] dark:text-blue-300 transition-transform group-hover:translate-x-0.5" />
                          </span>
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}

            <Link
              href={activeProgramTab === 'tests' ? '/test-series' : '/courses'}
              className="sm:hidden flex justify-center text-xs font-bold text-[#1E3A8A] dark:text-blue-300 items-center gap-1"
            >
              <span>{locale === 'hi' ? 'सभी देखें' : 'View All'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {/* Right Column: Announcements & Why Choose Us */}
          <div className="lg:col-span-4 space-y-8">

            {/* BPSC "What's New" Official Bulletin Card */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-white/10 p-6 shadow-md hover-lift space-y-4">
              <div className="flex justify-between items-center border-b border-blue-900/20 dark:border-white/10 pb-3">
                <h3 className="font-heading font-bold text-base text-[#1E3A8A] dark:text-amber-400 uppercase tracking-wide flex items-center gap-2 border-b-2 border-[#1E3A8A] pb-1">
                  <span>{t('home.whatsNew')}</span>
                </h3>
              </div>

              {/* Unified Live Website Updates Notice Board List — scrolls slowly on its own, stops on hover/touch */}
              <div ref={whatsNewBoxRef} className="max-h-[460px] overflow-y-auto pr-1 overscroll-contain">
                {whatsNewFeed.length === 0 ? (
                  <div className="p-8 text-center text-slate-400 dark:text-slate-500 font-medium text-xs border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl">
                    <span>No recent website updates posted yet. Check back soon!</span>
                  </div>
                ) : (() => {
                  const renderItem = (ann: (typeof whatsNewFeed)[number], idx: number, copy: boolean) => {
                    const content = (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-[9px] font-extrabold text-amber-700 dark:text-amber-400 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded-xl uppercase tracking-wider">
                              {ann.date}
                            </span>
                            {ann.isNew && (
                              <span className="text-[8px] font-extrabold bg-red-600 text-white px-1.5 py-0.5 rounded uppercase tracking-wider animate-pulse">
                                NEW
                              </span>
                            )}
                          </div>
                          {ann.isExternal && <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover:text-amber-500 transition-colors" />}
                        </div>
                        <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug group-hover:text-blue-800 dark:group-hover:text-amber-400 transition-colors">
                          {ann.text}
                        </p>
                      </div>
                    );

                    return ann.link ? (
                      ann.isExternal ? (
                        <a
                          key={idx}
                          tabIndex={copy ? -1 : undefined}
                          href={ann.link}
                          target="_blank"
                          rel="noreferrer"
                          className="block p-4 bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-white/10 rounded-2xl shadow-2xs transition-all cursor-pointer hover:border-amber-500/50 group"
                        >
                          {content}
                        </a>
                      ) : (
                        <Link
                          key={idx}
                          tabIndex={copy ? -1 : undefined}
                          href={ann.link}
                          className="block p-4 bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-white/10 rounded-2xl shadow-2xs transition-all cursor-pointer hover:border-amber-500/50 group"
                        >
                          {content}
                        </Link>
                      )
                    ) : (
                      <div
                        key={idx}
                        className="block p-4 bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-white/10 rounded-2xl shadow-2xs transition-all hover:border-amber-500/50 group"
                      >
                        {content}
                      </div>
                    );
                  };
                  return (
                    <>
                      <div ref={whatsNewLoopRef} className="space-y-3 pb-3">
                        {whatsNewFeed.map((ann, idx) => renderItem(ann, idx, false))}
                      </div>
                      {/* Second copy so the scroll can loop without a jump; hidden from screen readers */}
                      {whatsNewTicker && (
                        <div className="space-y-3 pb-3" aria-hidden="true">
                          {whatsNewFeed.map((ann, idx) => renderItem(ann, idx, true))}
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>
            </div>

            {/* Why Choose Us checklist */}


          </div>

        </div>
      </section>

      {/* 3.4 WHY FINAL ATTEMPT STANDS OUT SECTION (REAL GLASSMORPHISM DESIGN) */}

      {/* 3.4 WHY FINAL ATTEMPT STANDS OUT (MINIMALIST HIGH-END EDITORIAL DESIGN) */}
      <section className="py-12 sm:py-20 lg:py-28 bg-[var(--bg-color)] relative overflow-hidden">

        {/* Subtle Ambient Radial Gradients */}
        <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[350px] bg-gradient-to-r from-amber-500/5 via-blue-500/5 to-transparent blur-[120px] pointer-events-none" />

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8 sm:space-y-16 relative z-10">

          {/* Heading */}
          <div className="text-center max-w-5xl mx-auto space-y-4">
            <h2 className="text-3xl sm:text-4xl font-heading font-black text-slate-950 dark:text-white">
              {t('home.whyFinalAttempt')}
            </h2>

            <p className="text-sm sm:text-base text-slate-700 dark:text-slate-300 max-w-4xl mx-auto font-medium leading-relaxed">
              {t('home.whySubtitle')}
              <br />
              <span className="font-bold text-amber-700 dark:text-amber-400 block mt-2 text-base">
                {t('home.whyTagline')}
              </span>
            </p>
          </div>

          {/* Cards Grid */}
          <div
            ref={pillarsGridRef}
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-7"
          >
            {[
              {
                title: t('home.pillar1Title'),
                desc: t('home.pillar1Desc'),
                icon: Users,
                iconBg: 'bg-slate-900/5 text-slate-800 dark:bg-white/10 dark:text-slate-100 border border-slate-900/10 dark:border-white/10'
              },
              {
                title: t('home.pillar2Title'),
                desc: t('home.pillar2Desc'),
                icon: GraduationCap,
                iconBg: 'bg-slate-900/5 text-slate-800 dark:bg-white/10 dark:text-slate-100 border border-slate-900/10 dark:border-white/10'
              },
              {
                title: t('home.pillar3Title'),
                desc: t('home.pillar3Desc'),
                icon: Target,
                iconBg: 'bg-slate-900/5 text-slate-800 dark:bg-white/10 dark:text-slate-100 border border-slate-900/10 dark:border-white/10'
              },
              {
                title: t('home.pillar4Title'),
                desc: t('home.pillar4Desc'),
                icon: Edit3,
                iconBg: 'bg-slate-900/5 text-slate-800 dark:bg-white/10 dark:text-slate-100 border border-slate-900/10 dark:border-white/10'
              },
              {
                title: t('home.pillar5Title'),
                desc: t('home.pillar5Desc'),
                icon: BarChart2,
                iconBg: 'bg-slate-900/5 text-slate-800 dark:bg-white/10 dark:text-slate-100 border border-slate-900/10 dark:border-white/10'
              },
              {
                title: t('home.pillar6Title'),
                desc: t('home.pillar6Desc'),
                icon: Rocket,
                iconBg: 'bg-slate-900/5 text-slate-800 dark:bg-white/10 dark:text-slate-100 border border-slate-900/10 dark:border-white/10'
              }
            ].map((item, idx) => (
              <div
                key={idx}
                className="p-4 sm:p-6 rounded-2xl bg-white dark:bg-[#0F172A] border border-black/10 dark:border-white/10 shadow-sm flex flex-col justify-start space-y-2 sm:space-y-3"
              >
                {/* Header: Icon + Title Side-by-Side */}
                <div className="flex items-center gap-3 sm:gap-3.5">
                  <div className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center shrink-0 ${item.iconBg}`}>
                    <item.icon className="w-5 h-5" />
                  </div>

                  <h3 className="font-heading font-bold text-base sm:text-lg text-slate-900 dark:text-white leading-snug">
                    {item.title}
                  </h3>
                </div>

                {/* Description below */}
                <p className="text-xs sm:text-sm leading-relaxed text-slate-600 dark:text-slate-300 font-normal">
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3.44 CORE PREPARATION PORTAL QUICK ACCESS GRID (MATCHING ORIGINAL DESIGN) */}
      <section className="py-12 sm:py-20 bg-[var(--bg-color)] border-y border-slate-150 dark:border-white/10 relative z-10">
        {/* SVG Gradient Definition matching User Palette image (#8A2387 -> #E94057 -> #F27121) */}
        <svg className="w-0 h-0 absolute pointer-events-none" aria-hidden="true">
          <defs>
            <linearGradient id="icon-palette-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#8A2387" />
              <stop offset="50%" stopColor="#E94057" />
              <stop offset="100%" stopColor="#F27121" />
            </linearGradient>
          </defs>
        </svg>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">

          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4 sm:gap-6 max-w-7xl mx-auto">
            {[
              {
                title: t('home.quickCA'),
                icon: Newspaper,
                iconColor: 'text-slate-800 dark:text-slate-100',
                link: '/current-affairs'
              },
              {
                title: t('home.quickQuiz'),
                icon: Flame,
                iconColor: 'text-slate-800 dark:text-slate-100',
                link: '/daily-quiz',
                badge: 'HOT'
              },
              {
                title: t('home.quickPYQ'),
                icon: FileText,
                iconColor: 'text-slate-800 dark:text-slate-100',
                link: '/downloads/pyq'
              },
              {
                title: t('home.quickNCERT'),
                icon: BookOpen,
                iconColor: 'text-slate-800 dark:text-slate-100',
                link: '/downloads/ncert'
              },
              {
                title: t('home.quickRapid', 'RAPID REVISION MATERIAL (RRM)'),
                icon: Zap,
                iconColor: 'text-amber-600 dark:text-amber-400',
                link: '/downloads/rapid-revision',
                badge: 'HOT'
              },
              {
                title: t('home.quickUseful', 'USEFUL DOCUMENTS'),
                icon: Layers,
                iconColor: 'text-slate-800 dark:text-slate-100',
                link: '/downloads/useful-documents'
              },
              {
                title: t('home.quickValue'),
                icon: Lightbulb,
                iconColor: 'text-slate-800 dark:text-slate-100',
                link: '/downloads/value-added-mains'
              },
              {
                title: t('home.quickToppers'),
                icon: FileCheck,
                iconColor: 'text-slate-800 dark:text-slate-100',
                link: '/downloads/toppers-copies'
              },
              {
                title: t('home.quickSyllabus'),
                icon: Compass,
                iconColor: 'text-slate-800 dark:text-slate-100',
                link: '/syllabus-strategy'
              },
              {
                title: t('home.quickPublication'),
                imgSrc: '/favicon.png',
                link: '/downloads/fa-publication'
              }
            ].map((item, idx) => (
              <Link
                key={idx}
                href={item.link}
                className="group relative overflow-hidden rounded-2xl p-6 sm:p-8 text-center flex flex-col items-center justify-center gap-4 sm:gap-5 transition-all duration-300 hover-lift bg-white dark:bg-slate-900 shadow-sm hover:shadow-xl hover:scale-[1.03] border border-slate-200/80 dark:border-slate-800 cursor-pointer"
              >
                {item.badge && (
                  <span className="absolute top-3.5 right-3.5 inline-flex items-center gap-1 px-2 sm:px-2.5 py-0.5 rounded-full text-[9px] sm:text-[10px] font-extrabold uppercase tracking-wider bg-gradient-to-r from-red-600 via-orange-500 to-amber-500 text-white shadow-md shadow-orange-500/25 animate-pulse">
                    <Flame className="w-2.5 h-2.5 sm:w-3 sm:h-3 fill-current" />
                    {item.badge}
                  </span>
                )}
                <div className="flex items-center justify-center p-2">
                  {item.imgSrc ? (
                    <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-full overflow-hidden flex items-center justify-center group-hover:scale-110 transition-all duration-300">
                      <img src={item.imgSrc} alt={item.title} className="w-full h-full object-cover" />
                    </div>
                  ) : item.icon ? (
                    <item.icon className={`w-10 h-10 sm:w-11 sm:h-11 ${item.iconColor} stroke-[2.2] group-hover:scale-110 transition-all duration-300`} />
                  ) : null}
                </div>
                <h3 className="font-heading font-bold text-[11px] sm:text-xs lg:text-[12.5px] text-slate-800 dark:text-white uppercase tracking-wider leading-snug">
                  {item.title}
                </h3>
              </Link>
            ))}
          </div>

        </div>
      </section>

      {/* 3.45 YOUTUBE INTEGRATION VIDEOS SECTION */}
      {latestVideos.length > 0 && (
        <section className="py-12 sm:py-20 bg-[var(--bg-color)] border-t border-slate-100 dark:border-white/[0.06]">
          <div className="max-w-8xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end gap-4 max-w-7xl mx-auto">
              <div className="space-y-3">
                <h2 className="text-3xl font-heading font-black text-slate-900 dark:text-white leading-tight">
                  {t('home.latestChannel')}
                </h2>

              </div>
              <Link
                href="https://www.youtube.com/@FinalAttemptOfficial/videos"
                className="btn-outline text-xs flex items-center gap-1.5 shrink-0"
              >
                <span>{t('home.viewAllVideos')}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 max-w-7xl mx-auto">
              {latestVideos.map((video) => (
                <div
                  key={video.youtubeVideoId}
                  className="course-card-premium rounded-2xl overflow-hidden flex flex-col justify-between"
                >
                  <div className="space-y-4">
                    {/* Embedded Player */}
                    {/* YouTube Facade: shows thumbnail, loads iframe only on click (saves ~500KB of YouTube JS) */}
                    <YoutubeFacade videoId={video.youtubeVideoId} title={video.title} />

                    <div className="p-6 space-y-3">
                      <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase">
                        Published · {new Date(video.publishedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}
                      </p>
                      <h3 className="font-heading font-extrabold text-sm text-slate-900 dark:text-white line-clamp-2 leading-snug">
                        {video.title}
                      </h3>
                      {video.description && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                          {video.description}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="p-6 pt-0 border-t border-slate-50 dark:border-white/[0.04] mt-auto">
                    <a
                      href={`https://www.youtube.com/watch?v=${video.youtubeVideoId}`}
                      target="_blank"
                      rel="noreferrer"
                      className="btn-primary w-full text-center text-xs flex justify-center items-center gap-1.5"
                    >
                      <span>{t('home.watchOnYoutube')}</span>
                      <Video className="w-4 h-4" />
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 3.48 ARTICLES & INSIGHTS BLOGS SECTION (EXPANDABLE MODAL CARDS) */}
      <section className="py-12 sm:py-20 bg-[var(--bg-color)] border-t border-slate-100 dark:border-white/[0.06]">
        <div className="max-w-8xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end gap-4 max-w-7xl mx-auto">
            <div className="space-y-3">

              <h2 className="text-3xl sm:text-4xl font-heading font-black text-slate-900 dark:text-white leading-tight">
                {t('home.latestArticles')}
              </h2>
            </div>
            <Link
              href={locale === 'hi' ? '/blog-hindi' : '/blog'}
              className="btn-outline text-xs flex items-center gap-1.5 shrink-0"
            >
              <span>{t('home.exploreArticles')}</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          {/* Cards Grid Matching Modern Design */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 max-w-7xl mx-auto">
            {blogsList
              .filter(blog => {
                const bTarget = ((blog as { publish_target?: string; publishTarget?: string }).publish_target || (blog as { publish_target?: string; publishTarget?: string }).publishTarget || 'both');
                if (locale === 'hi') return bTarget === 'hindi' || bTarget === 'both';
                return bTarget === 'english' || bTarget === 'both';
              })
              .slice(0, 3)
              .map((blog) => {
                const bTarget = ((blog as { publish_target?: string; publishTarget?: string }).publish_target || (blog as { publish_target?: string; publishTarget?: string }).publishTarget || 'both');
                const isHindiBlog = bTarget === 'hindi' || locale === 'hi';
                const displayTitle = isHindiBlog ? (blog.title_hi || blog.title) : blog.title;
                const displayBlurb = isHindiBlog ? (blog.blurb_hi || blog.blurb || blog.content_hi || blog.content) : (blog.blurb || blog.content);
                const blogHref = bTarget === 'hindi' ? '/blog-hindi' : `/blog/${blog.slug || blog.id}`;

                return (
                  <Link
                    key={blog.id}
                    href={blogHref}
                    className="group bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-white/10 rounded-2xl overflow-hidden shadow-sm hover:shadow-xl hover:border-amber-500/50 transition-all duration-300 flex flex-col justify-between cursor-pointer"
                  >
                    <div className="space-y-4">
                      {/* Card Image Cover */}
                      <div className="relative aspect-[16/9] w-full overflow-hidden bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                        <img
                          src={resolveUrl(blog.imageUrl || blog.cover_image_url || blog.photo || blog.displayImage) || 'https://images.unsplash.com/photo-1434030216411-0b793f4b4173?auto=format&fit=crop&q=80&w=800'}
                          alt={displayTitle}
                          loading="lazy"
                          decoding="async"
                          onError={(e) => {
                            (e.target as HTMLImageElement).src = 'https://images.unsplash.com/photo-1434030216411-0b793f4b4173?auto=format&fit=crop&q=80&w=800';
                          }}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        />
                        <div className="absolute top-3 left-3">
                          <span className="text-[9px] font-extrabold uppercase tracking-wider text-amber-900 bg-amber-400/90 backdrop-blur-md px-2.5 py-1 rounded-xl shadow-sm">
                            {blog.category || 'EXAM STRATEGY'}
                          </span>
                        </div>
                      </div>

                      {/* Card Body Content */}
                      <div className="p-6 space-y-3">
                        <h3 className="font-heading font-extrabold text-base text-slate-900 dark:text-white group-hover:text-amber-600 dark:group-hover:text-amber-400 transition-colors line-clamp-2 leading-snug">
                          {displayTitle}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-3 leading-relaxed">
                          {displayBlurb ? String(displayBlurb).replace(/<[^>]*>?/gm, '').slice(0, 140) + '...' : 'Read our comprehensive exam strategy breakdown...'}
                        </p>
                      </div>
                    </div>

                    {/* Card Footer Author & Expand Button */}
                    <div className="px-6 pb-6 pt-2 border-t border-slate-100 dark:border-white/5 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-full bg-slate-900 text-amber-400 flex items-center justify-center font-bold text-[10px]">
                          {(blog.author ? String(blog.author) : 'Final Attempt').charAt(0)}
                        </div>
                        <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                          {blog.author || (locale === 'hi' ? 'फ़ाइनल अटेम्प्ट' : 'Final Attempt')}
                        </span>
                      </div>

                      <span className="text-slate-400 group-hover:text-amber-500 group-hover:translate-x-1 group-hover:-translate-y-1 transition-transform">
                        <ArrowRight className="w-4 h-4 -rotate-45" />
                      </span>
                    </div>
                  </Link>
                );
              })}
          </div>
        </div>
      </section>

      {/* EXPANDED ARTICLE MODAL OVERLAY */}
      {expandedBlog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-950/80 backdrop-blur-md animate-fade-in">
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 w-full max-w-4xl max-h-[90vh] rounded-3xl overflow-hidden shadow-2xl flex flex-col justify-between"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header Bar */}
            <div className="p-6 border-b border-slate-100 dark:border-white/10 flex items-center justify-between bg-slate-50/50 dark:bg-slate-900/50">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-600 bg-amber-500/10 px-3 py-1 rounded-xl border border-amber-500/20">
                  {expandedBlog.category || 'ARTICLE'}
                </span>
                <span className="text-xs text-slate-400 font-semibold">
                  • {expandedBlog.readTime || '5 min read'}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setExpandedBlog(null)}
                className="w-9 h-9 rounded-full bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-amber-500 hover:text-slate-950 font-bold flex items-center justify-center transition-all cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Modal Body Content Area */}
            <div className="p-6 sm:p-10 overflow-y-auto space-y-6">
              {/* Cover Image */}
              {(expandedBlog.imageUrl || expandedBlog.cover_image_url || expandedBlog.photo || expandedBlog.displayImage) && (
                <div className="w-full max-h-[380px] rounded-2xl overflow-hidden bg-slate-950 flex items-center justify-center p-1 shadow-md border border-slate-200 dark:border-white/10">
                  <img
                    src={resolveUrl(expandedBlog.imageUrl || expandedBlog.cover_image_url || expandedBlog.photo || expandedBlog.displayImage)}
                    alt={expandedBlog.title}
                    className="max-h-[360px] w-auto max-w-full object-contain rounded-xl"
                  />
                </div>
              )}

              <div className="space-y-3">
                <h2 className="text-2xl sm:text-4xl font-heading font-black text-slate-900 dark:text-white leading-tight">
                  {expandedBlog.title}
                </h2>
                <div className="flex items-center gap-3 text-xs text-slate-400 font-medium border-b border-slate-100 dark:border-white/10 pb-4">
                  <span>Written by <strong className="text-slate-700 dark:text-slate-200">{expandedBlog.author || 'Final Attempt'}</strong></span>
                  <span>•</span>
                  <span>Published {expandedBlog.publishDate || 'Recent'}</span>
                </div>
              </div>

              {/* Rich Body Content */}
              <div
                className="prose dark:prose-invert max-w-none text-slate-700 dark:text-slate-300 text-sm sm:text-base leading-relaxed space-y-4
                  [&_h1]:text-2xl [&_h1]:font-black [&_h1]:font-heading
                  [&_h2]:text-xl [&_h2]:font-bold [&_h2]:font-heading
                  [&_p]:leading-relaxed [&_ul]:list-disc [&_ul]:pl-6"
                dangerouslySetInnerHTML={{ __html: expandedBlog.content || expandedBlog.blurb || expandedBlog.summary || 'Content details loading...' }}
              />
            </div>

            {/* Modal Footer Bar */}
            <div className="p-6 border-t border-slate-100 dark:border-white/10 flex flex-col sm:flex-row justify-between items-center gap-4 bg-slate-50/50 dark:bg-slate-900/50">
              <span className="text-xs text-slate-400 font-semibold">
                Share this article with fellow civil services aspirants.
              </span>
              <button
                type="button"
                onClick={() => setExpandedBlog(null)}
                className="px-6 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold rounded-xl text-xs uppercase tracking-wider shadow-sm transition-all cursor-pointer"
              >
                Close Article
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3.5 PREMIUM TESTIMONIALS SECTION */}
      <section className="py-12 sm:py-20 bg-gradient-to-b from-[var(--bg-color)] to-slate-50 dark:from-[var(--bg-color)] dark:to-[var(--bg-color)] border-t border-slate-100 dark:border-white/[0.06] overflow-hidden">
        <div className="max-w-8xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="text-center max-w-2xl mx-auto space-y-4">
            <span className="text-xs font-bold text-amber-700 dark:text-amber-400 bg-amber-500/10 border border-amber-500/20 px-3 py-1.5 rounded-xl uppercase tracking-widest">
              {t('home.mentorsPen')}
            </span>
            <p className="text-s font-extrabold text-slate-900 dark:text-white max-w-md mx-auto">
              {t('home.mentorsWords')}
            </p>
          </div>

          <TestimonialCarousel />
        </div>
      </section>

      {/* 3.6 ABOUT FINAL ATTEMPT DETAILS */}
      <section className="py-12 sm:py-20 bg-slate-50 dark:bg-white/[0.02] border-t border-slate-100 dark:border-white/[0.06]">
        <div className="max-w-8xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">

            {/* Left Column: About Final Attempt */}
            <div className="lg:col-span-7 space-y-6">

              <h2 className="text-3xl font-heading font-black text-slate-900 dark:text-white leading-tight">
                {t('home.aboutTitle')}
              </h2>

              <div className="space-y-4 text-slate-600 dark:text-slate-400 text-xs sm:text-sm leading-relaxed">
                <p>{t('home.aboutP1')}</p>
                <p>{t('home.aboutP2')}</p>
                <p>{t('home.aboutP3')}</p>
                <p>{t('home.aboutP4')}</p>
              </div>
            </div>

            {/* Right Column: Community & Call to Action */}
            <div className="lg:col-span-5 bg-white dark:bg-slate-900/40 p-8 rounded-2xl border border-slate-100/80 dark:border-white/[0.06] shadow-sm space-y-6">
              <h3 className="font-heading font-extrabold text-lg text-slate-900 dark:text-white">
                {t('home.communityTitle')}
              </h3>

              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {t('home.communityDesc')}
              </p>

              <div className="pt-4 border-t border-slate-50 dark:border-white/[0.04] space-y-4">
                <div className="text-[#1E3A8A] dark:text-amber-500 font-extrabold text-sm sm:text-base tracking-wide flex items-center gap-2">
                  <span>🎯</span>
                  <span>{t('home.communityTagline')}</span>
                </div>

                <div className="flex gap-4">
                  <a
                    href="#book-session"
                    className="btn-primary text-xs w-full text-center flex justify-center items-center gap-1.5"
                  >
                    <span>{t('home.getMentorship')}</span>
                    <ChevronRight className="w-4 h-4" />
                  </a>
                </div>
              </div>
            </div>

          </div>
        </div>
      </section>

      {/* 3.7 FINAL ATTEMPT OFFICIAL MOBILE LEARNING SUITE */}
      <section id="download-app" className="py-16 sm:py-24 transition-colors duration-200 relative overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          
          {/* Main Showcase Stage Card with rich backdrop & subtle ambient glows */}
          <div
            className="relative overflow-hidden rounded-[36px] p-6 sm:p-10 lg:p-14 shadow-2xl border transition-all duration-300"
            style={{
              backgroundColor: isDark ? '#0A0F1D' : '#FFFFFF',
              borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#FDE68A',
              color: isDark ? '#FFFFFF' : '#0F172A',
              boxShadow: isDark 
                ? '0 25px 60px -15px rgba(0, 0, 0, 0.7), inset 0 1px 0 rgba(255, 255, 255, 0.05)'
                : '0 25px 60px -20px rgba(15, 23, 42, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.9)'
            }}
          >
            {/* Ambient Radial Spotlight (Warm Amber top-left + Royal Blue center-right behind phone) */}
            <div className="absolute top-0 right-0 sm:right-12 w-96 h-96 rounded-full bg-amber-500/[0.08] dark:bg-amber-500/[0.12] blur-3xl pointer-events-none" />
            <div className="absolute bottom-0 right-1/4 w-[28rem] h-[28rem] rounded-full bg-blue-600/[0.06] dark:bg-blue-600/[0.1] blur-3xl pointer-events-none" />
            <div className="absolute -bottom-16 -left-16 w-80 h-80 rounded-full bg-emerald-500/[0.05] dark:bg-emerald-500/[0.07] blur-3xl pointer-events-none" />

            <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
              
              {/* Left Column: Final Attempt Mobile Value Proposition */}
              <div className="lg:col-span-7 space-y-7">
                
                {/* Main Heading */}
                <div className="space-y-2">
                  <h2 
                    className="text-3xl sm:text-4xl lg:text-5xl font-heading font-black tracking-tight leading-[1.15]"
                    style={{ color: isDark ? '#FFFFFF' : '#0A0F1D' }}
                  >
                    {t('nav.appShowcaseTitle', "Let's make your attempt final with")}{' '}
                    <span className="text-[#F59E0B]">
                      FINAL ATTEMPT
                    </span>
                  </h2>
                  <p 
                    className="text-base sm:text-lg font-bold tracking-wide"
                    style={{ color: isDark ? '#FBBF24' : '#1E3A8A' }}
                  >
                    {t('nav.appShowcaseTagline', 'Ready for your Final Attempt?')}
                  </p>
                  <p 
                    className="text-xs sm:text-sm leading-relaxed max-w-2xl font-medium pt-1"
                    style={{ color: isDark ? '#F1F5F9' : '#334155' }}
                  >
                    {t('nav.appShowcaseDesc', "India's dedicated BPSC learning app. Practice topic-wise PYQs with reverse engineering, read bilingual daily current affairs capsules, and study with top faculty guidance right on your phone.")}
                  </p>
                </div>

                {/* Structured 3 Feature Advantage Rows — High contrast, zero muddy grey */}
                <div className="space-y-3 pt-1">
                  {/* Row 1: TEST SERIES */}
                  <div
                    className="flex items-start gap-3.5 p-3.5 rounded-2xl border transition-all duration-200 hover:shadow-sm"
                    style={{
                      backgroundColor: isDark ? '#111827' : '#FFFFFF',
                      borderColor: isDark ? 'rgba(59, 130, 246, 0.35)' : '#BFDBFE'
                    }}
                  >
                    <div 
                      className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 font-extrabold text-sm border"
                      style={{
                        backgroundColor: isDark ? 'rgba(59, 130, 246, 0.2)' : 'rgba(59, 130, 246, 0.1)',
                        borderColor: isDark ? 'rgba(59, 130, 246, 0.4)' : 'rgba(59, 130, 246, 0.25)',
                        color: isDark ? '#60A5FA' : '#1D4ED8'
                      }}
                    >
                      <Target className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 
                        className="text-xs sm:text-sm font-extrabold flex items-center gap-2"
                        style={{ color: isDark ? '#FFFFFF' : '#0A0F1D' }}
                      >
                        <span>{t('nav.appFeature1Title', 'TEST SERIES')}</span>
                        <span 
                          className="text-[10px] font-bold px-2 py-0.5 rounded-full border"
                          style={{
                            backgroundColor: isDark ? 'rgba(245, 158, 11, 0.2)' : 'rgba(245, 158, 11, 0.15)',
                            borderColor: isDark ? 'rgba(245, 158, 11, 0.4)' : '#FDE68A',
                            color: isDark ? '#FCD34D' : '#B45309'
                          }}
                        >
                          {t('nav.appFeature1Tag', 'Topic-Wise')}
                        </span>
                      </h4>
                      <p 
                        className="text-[11px] sm:text-xs mt-0.5 leading-snug"
                        style={{ color: isDark ? '#E2E8F0' : '#475569' }}
                      >
                        {t('nav.appFeature1Desc', 'Timed sectional & full mock test series with real-time negative-mark analysis.')}
                      </p>
                    </div>
                  </div>

                  {/* Row 2: DAILY CURRENT AFFAIRS */}
                  <div
                    className="flex items-start gap-3.5 p-3.5 rounded-2xl border transition-all duration-200 hover:shadow-sm"
                    style={{
                      backgroundColor: isDark ? '#111827' : '#FFFDF5',
                      borderColor: isDark ? 'rgba(245, 158, 11, 0.35)' : '#FDE68A'
                    }}
                  >
                    <div 
                      className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border"
                      style={{
                        backgroundColor: isDark ? 'rgba(245, 158, 11, 0.2)' : 'rgba(245, 158, 11, 0.15)',
                        borderColor: isDark ? 'rgba(245, 158, 11, 0.4)' : 'rgba(245, 158, 11, 0.3)',
                        color: isDark ? '#FCD34D' : '#B45309'
                      }}
                    >
                      <Video className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 
                        className="text-xs sm:text-sm font-extrabold flex items-center gap-2"
                        style={{ color: isDark ? '#FFFFFF' : '#0A0F1D' }}
                      >
                        <span>{t('nav.appFeature2Title', 'DAILY CURRENT AFFAIRS')}</span>
                        <span 
                          className="text-[10px] font-bold px-2 py-0.5 rounded-full border"
                          style={{
                            backgroundColor: isDark ? 'rgba(16, 185, 129, 0.2)' : 'rgba(16, 185, 129, 0.15)',
                            borderColor: isDark ? 'rgba(16, 185, 129, 0.4)' : '#BBF7D0',
                            color: isDark ? '#6EE7B7' : '#047857'
                          }}
                        >
                          {t('nav.appFeature2Tag', '1080p HD')}
                        </span>
                      </h4>
                      <p 
                        className="text-[11px] sm:text-xs mt-0.5 leading-snug"
                        style={{ color: isDark ? '#E2E8F0' : '#475569' }}
                      >
                        {t('nav.appFeature2Desc', 'High-definition streaming with live faculty chat, bookmarking & full replay archive.')}
                      </p>
                    </div>
                  </div>

                  {/* Row 3: QUIZ */}
                  <div
                    className="flex items-start gap-3.5 p-3.5 rounded-2xl border transition-all duration-200 hover:shadow-sm"
                    style={{
                      backgroundColor: isDark ? '#111827' : '#F0FDF4',
                      borderColor: isDark ? 'rgba(16, 185, 129, 0.35)' : '#BBF7D0'
                    }}
                  >
                    <div 
                      className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border"
                      style={{
                        backgroundColor: isDark ? 'rgba(16, 185, 129, 0.2)' : 'rgba(16, 185, 129, 0.15)',
                        borderColor: isDark ? 'rgba(16, 185, 129, 0.4)' : 'rgba(16, 185, 129, 0.3)',
                        color: isDark ? '#6EE7B7' : '#047857'
                      }}
                    >
                      <Download className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 
                        className="text-xs sm:text-sm font-extrabold flex items-center gap-2"
                        style={{ color: isDark ? '#FFFFFF' : '#0A0F1D' }}
                      >
                        <span>{t('nav.appFeature3Title', 'QUIZ')}</span>
                        <span 
                          className="text-[10px] font-bold px-2 py-0.5 rounded-full border"
                          style={{
                            backgroundColor: isDark ? 'rgba(59, 130, 246, 0.2)' : 'rgba(59, 130, 246, 0.15)',
                            borderColor: isDark ? 'rgba(59, 130, 246, 0.4)' : '#BFDBFE',
                            color: isDark ? '#93C5FD' : '#1D4ED8'
                          }}
                        >
                          {t('nav.appFeature3Tag', 'Bilingual')}
                        </span>
                      </h4>
                      <p 
                        className="text-[11px] sm:text-xs mt-0.5 leading-snug"
                        style={{ color: isDark ? '#E2E8F0' : '#475569' }}
                      >
                        {t('nav.appFeature3Desc', 'Daily 6 exam-relevant editorial summaries and high-yield offline downloadable revision PDFs.')}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Redesigned Premium CTA & Social Proof Strip (Zero Muddy Grey) */}
                <div className="pt-2 flex flex-wrap items-center gap-4">
                  {/* Official Google Play Store Badge */}
                  <a
                    href="https://play.google.com/store/apps/details?id=com.nighwantech.finalattempt"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group inline-flex items-center gap-3 px-5 py-2.5 rounded-xl bg-black hover:bg-neutral-900 text-white border border-neutral-800 hover:border-amber-400 shadow-md hover:shadow-lg transition-all duration-200 cursor-pointer"
                  >
                    <div className="w-7 h-7 flex items-center justify-center shrink-0">
                      <svg className="w-6 h-6 group-hover:scale-105 transition-transform" viewBox="0 0 512 512" aria-hidden="true">
                        <path fill="#00D2FF" d="M47.7 20.3c-7.3 7.8-11.7 19.3-11.7 34v403.4c0 14.7 4.4 26.2 11.7 34l1.9 1.8 225.8-225.8v-5.4L49.6 18.5l-1.9 1.8z" />
                        <path fill="#00E676" d="M351.4 330.4l-75.9-75.9v-5.4l75.9-75.9 1.8 1 89.8 51.1c25.6 14.5 25.6 38.4 0 53l-89.8 51.1-1.8 1.1z" />
                        <path fill="#FF3D00" d="M353.2 329.4L275.5 251.7 47.7 479.5c8.4 8.9 22.3 10 37.8 1.2l267.7-151.3z" />
                        <path fill="#FFD600" d="M353.2 178.6L85.5 27.3C70 18.5 56.1 19.6 47.7 28.5l227.8 227.8 77.7-77.7z" />
                      </svg>
                    </div>
                    <div className="text-left font-sans leading-none">
                      <span className="text-[10px] uppercase font-bold tracking-wider text-white/90 block">
                        GET IT ON
                      </span>
                      <span className="text-[19px] font-bold text-white tracking-tight block mt-0.5">
                        Google Play
                      </span>
                    </div>
                  </a>

                  {/* Rating Pill Badge: Warm Amber Theme */}
                  <div 
                    className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border"
                    style={{
                      backgroundColor: isDark ? 'rgba(245, 158, 11, 0.15)' : 'rgba(245, 158, 11, 0.1)',
                      borderColor: isDark ? 'rgba(245, 158, 11, 0.35)' : '#FDE68A'
                    }}
                  >
                    <div className="flex text-amber-500">
                      <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                    </div>
                    <div className="leading-tight">
                      <span 
                        className="text-xs font-extrabold"
                        style={{ color: isDark ? '#FFFFFF' : '#0A0F1D' }}
                      >
                        4.8
                      </span>
                      <span 
                        className="text-[10px] ml-1 font-bold"
                        style={{ color: isDark ? '#FCD34D' : '#B45309' }}
                      >
                        {t('nav.appPlayRating', 'Rating')}
                      </span>
                    </div>
                  </div>

                  {/* Play Protect Verified Pill Badge: Fresh Emerald Theme */}
                  <div 
                    className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border"
                    style={{
                      backgroundColor: isDark ? 'rgba(16, 185, 129, 0.15)' : 'rgba(16, 185, 129, 0.1)',
                      borderColor: isDark ? 'rgba(16, 185, 129, 0.35)' : '#BBF7D0'
                    }}
                  >
                    <ShieldCheck 
                      className="w-4 h-4" 
                      style={{ color: isDark ? '#34D399' : '#059669' }} 
                    />
                    <span 
                      className="text-xs font-bold leading-tight"
                      style={{ color: isDark ? '#6EE7B7' : '#047857' }}
                    >
                      {t('nav.appPlayVerified', 'Verified Safe')}
                    </span>
                  </div>
                </div>

              </div>

              {/* Right Column: Hero Stage Spotlight Presentation of iPhone Showcase */}
              <div className="lg:col-span-5 flex flex-col justify-center items-center relative py-4">
                
                {/* Spotlight Backdrop Radial behind iPhone */}
                <div 
                  className="absolute -inset-6 rounded-full blur-3xl pointer-events-none opacity-80"
                  style={{
                    background: isDark
                      ? 'radial-gradient(circle at center, rgba(245, 158, 11, 0.18) 0%, rgba(30, 58, 138, 0.12) 50%, transparent 75%)'
                      : 'radial-gradient(circle at center, rgba(251, 191, 36, 0.22) 0%, rgba(59, 130, 246, 0.1) 50%, transparent 75%)'
                  }}
                />

                {/* iPhone Hardware Outer Frame (Ultra-Slim Titanium Showcase) */}
                <div className="relative">
                  <div
                    className="relative w-[245px] sm:w-[265px] rounded-[46px] p-[5px] border-[2px] transition-all"
                    style={{
                      backgroundColor: '#090D16',
                      borderColor: isDark ? '#334155' : '#1E293B',
                      boxShadow: isDark
                        ? '0 25px 50px -12px rgba(0,0,0,0.9), 0 0 0 1px rgba(255,255,255,0.08)'
                        : '0 20px 40px -12px rgba(15,23,42,0.25), 0 0 0 1px rgba(15,23,42,0.2)'
                    }}
                  >
                    {/* iPhone Side Hardware Buttons (Flush Profile) */}
                    <div className="absolute -left-[3px] top-[68px] w-[2px] h-[16px] bg-slate-500 rounded-l-xs" />
                    <div className="absolute -left-[3px] top-[96px] w-[2px] h-[30px] bg-slate-500 rounded-l-xs" />
                    <div className="absolute -left-[3px] top-[134px] w-[2px] h-[30px] bg-slate-500 rounded-l-xs" />
                    <div className="absolute -right-[3px] top-[102px] w-[2px] h-[44px] bg-slate-500 rounded-r-xs" />

                    {/* iPhone Inner Bezel Screen: Matches Exact Aspect Ratio (266 / 592) */}
                    <div
                      className="relative rounded-[40px] overflow-hidden bg-white shadow-inner"
                      style={{ aspectRatio: '266 / 592' }}
                    >
                      {/* iOS Dynamic Island */}
                      <div className="absolute top-2 left-1/2 -translate-x-1/2 z-20 flex items-center justify-between px-2 py-0.5 w-[72px] h-[17px] bg-black rounded-full shadow-md border border-neutral-850 pointer-events-none">
                        {/* Front Camera Lens */}
                        <div className="w-1.5 h-1.5 rounded-full bg-neutral-950 border border-neutral-750 flex items-center justify-center">
                          <div className="w-0.5 h-0.5 rounded-full bg-blue-900" />
                        </div>
                        {/* Sensor */}
                        <div className="w-1.5 h-1.5 rounded-full bg-neutral-950" />
                      </div>

                      {/* Actual Final Attempt Mobile App Screen Image (Crisp, 100% Filled, Zoomed Out) */}
                      <NextImage
                        src="/app-screenshot.png"
                        alt="Final Attempt iOS Mobile App Showcase"
                        fill
                        sizes="(max-width: 640px) 245px, 265px"
                        className="object-contain object-top select-none pointer-events-none"
                        style={{ imageRendering: '-webkit-optimize-contrast' }}
                      />

                      {/* iOS Subtle Screen Glare overlay */}
                      <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/[0.03] to-transparent pointer-events-none z-10" />

                      {/* iOS Home Indicator Bar */}
                      <div className="absolute bottom-1.5 left-1/2 -translate-x-1/2 z-20 w-22 h-[3px] bg-slate-800/60 backdrop-blur-md rounded-full pointer-events-none" />
                    </div>
                  </div>

                  {/* Stage Pedestal Grounding Shadow underneath phone */}
                  <div 
                    className="w-[85%] h-5 mx-auto mt-3 rounded-[100%] blur-md pointer-events-none"
                    style={{
                      background: isDark
                        ? 'radial-gradient(ellipse at center, rgba(0,0,0,0.8) 0%, transparent 75%)'
                        : 'radial-gradient(ellipse at center, rgba(15,23,42,0.3) 0%, transparent 75%)'
                    }}
                  />
                </div>

              </div>

            </div>
          </div>
        </div>
      </section>

      {/* 4. STRATEGY LEAD CAPTURE FORM */}
      <section id="book-session" className="py-12 sm:py-16 bg-[var(--bg-color)] border-t border-slate-100 dark:border-white/[0.06]">
        <div className="max-w-4xl mx-auto px-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-8 sm:p-12 border border-slate-100 dark:border-white/[0.06] shadow-sm relative overflow-hidden">
            <div className="text-center space-y-4 mb-8">
              <h3 className="text-2xl font-heading font-extrabold text-slate-900 dark:text-white">
                {t('home.counselingTitle')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                {t('home.counselingDesc')}
              </p>
            </div>

            {formSuccess ? (
              <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 p-6 rounded-2xl text-center space-y-2">
                <CheckCircle className="w-10 h-10 text-emerald-500 mx-auto" />
                <h5 className="font-bold text-sm">Session Registration Successful!</h5>
                <p className="text-xs text-emerald-600 dark:text-emerald-400">Our senior counselor will contact you within 24 hours to schedule your slot.</p>
              </div>
            ) : (
              <form onSubmit={handleSubmitLead} className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider" htmlFor="home-lead-name">{t('home.fullName')}</label>
                  <input
                    id="home-lead-name"
                    type="text"
                    required
                    placeholder={t('home.enterName', 'Enter your name')}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-4 py-3 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider" htmlFor="home-lead-mobile">{t('home.mobileNumber')}</label>
                  <input
                    id="home-lead-mobile"
                    type="tel"
                    required
                    pattern="[0-9]{10}"
                    placeholder={t('home.enterMobile', 'Enter mobile number')}
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value)}
                    className="w-full px-4 py-3 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider" htmlFor="home-lead-exam">{t('home.targetExam')}</label>
                  <select
                    id="home-lead-exam"
                    value={targetExam}
                    onChange={(e) => setTargetExam(e.target.value)}
                    className="w-full px-4 py-3 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  >
                    <option value="BPSC Foundation Batch">{t('home.optFoundation', 'BPSC Foundation Batch')}</option>
                    <option value="BPSC Target Batch">{t('home.optTarget', 'BPSC Target Batch')}</option>
                    <option value="Prelims Test Series">{t('home.optPrelimsTS', 'Prelims Test Series')}</option>
                    <option value="Mains Answer Writing">{t('home.optMainsAW', 'Mains Answer Writing')}</option>
                  </select>
                </div>
                <div className="sm:col-span-3 pt-4 flex flex-col sm:flex-row justify-between items-center gap-4 border-t border-slate-100 dark:border-white/[0.06] mt-4">
                  <p className="text-[10px] text-slate-400 font-medium">
                    {t('home.leadConsentDesc', 'By submitting, you agree to receive exam updates and counsel calls.')}
                  </p>
                  <div className="flex gap-4 w-full sm:w-auto">
                    <button
                      type="submit"
                      className="flex-grow sm:flex-none flex items-center justify-center gap-2 px-6 py-3 bg-[#F59E0B] hover:bg-amber-600 text-white font-bold rounded-xl text-xs shadow-md transition-all hover:-translate-y-0.5 active:translate-y-0 cursor-pointer"
                    >
                      <span>{t('home.bookSessionBtn')}</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>


                    <a
                      href="https://wa.me/919709992093"
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-center gap-2 p-4 bg-[#22C55E] hover:bg-green-600 text-white font-bold rounded-2xl shadow-3xs text-xs transition-colors"
                    >
                      <NextImage
                        src="/whatsapp-icon.svg"
                        alt="WhatsApp"
                        width={20}
                        height={20}
                        className="w-4 h-4"
                      />

                      <span>{t('home.whatsappChat')}</span>
                    </a>
                  </div>
                </div>
              </form>
            )}
          </div>
        </div>
      </section>

      {/* 5. BOTTOM BAR KEY HIGHLIGHTS */}
      <footer className="w-full bg-[#0F172A] text-white py-6 border-t border-slate-800">
        <div className="max-w-8xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
            {[
              { titleKey: 'home.hlDailyCA', fallbackTitle: 'Daily Current Affairs', subKey: 'home.hlDailyCASub', fallbackSub: 'Stay updated every day', icon: Calendar, delay: '0s' },
              { titleKey: 'home.hlExpertStrategy', fallbackTitle: 'Expert Strategy', subKey: 'home.hlExpertStrategySub', fallbackSub: 'Smart approach for every exam', icon: Compass, delay: '0.4s' },
              { titleKey: 'home.hlPerfTracking', fallbackTitle: 'Performance Tracking', subKey: 'home.hlPerfTrackingSub', fallbackSub: 'Monitor your prep progress', icon: TrendingUp, delay: '0.8s' },
              { titleKey: 'home.hlAccessibleAnytime', fallbackTitle: 'Accessible Anytime', subKey: 'home.hlAccessibleAnytimeSub', fallbackSub: 'Learn anytime, anywhere', icon: ShieldCheck, delay: '1.2s' }
            ].map((hl, idx) => (
              <div key={idx} className="flex items-center gap-4 border-r border-slate-800 last:border-none px-4">
                <div className="w-10 h-10 rounded-xl bg-slate-800 flex items-center justify-center text-amber-400 shrink-0">
                  <hl.icon className="w-5 h-5" />
                </div>
                <div>
                  <h4
                    className="text-xs font-bold text-amber-400 tracking-wide animate-text-blink"
                    style={{ animationDelay: hl.delay }}
                  >
                    {t(hl.titleKey, hl.fallbackTitle)}
                  </h4>
                  <p className="text-[10px] text-slate-400 font-semibold mt-0.5">
                    {t(hl.subKey, hl.fallbackSub)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </footer>

      {/* 🌟 PROMOTIONAL OVERLAY BANNER POPUP MODAL (FIRST-VISIT) */}
      <PromoOverlayModal banner={promoBanner} />

    </div>
  );
}

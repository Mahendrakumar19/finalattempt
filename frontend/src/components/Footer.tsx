/* eslint-disable @typescript-eslint/no-explicit-any */
'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Mail,
  MapPin,
  PhoneCall,
  Users,
  ChevronRight,
  Sparkles,
  ArrowRight,
} from 'lucide-react';

import {
  FaFacebookF,
  FaInstagram,
  FaYoutube,
  FaTelegramPlane,
} from 'react-icons/fa';
import { db } from '@/services/db';
import { useTranslation } from '@/context/LocaleContext';
import Image from 'next/image';

/** Total site visits, counted up once when the footer first shows it. */
function VisitorCounter({ count, label }: { count: number; label: string }) {
  const [shown, setShown] = useState(count);
  const [started, setStarted] = useState(false);

  useEffect(() => {
    // Count up from 85% only the first time; later updates (the increment call) just settle on the new number
    if (started || typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setShown(count);
      return;
    }
    setStarted(true);
    const from = Math.floor(count * 0.85);
    const startAt = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const p = Math.min(1, (now - startAt) / 1200);
      const eased = 1 - Math.pow(1 - p, 3);
      setShown(Math.round(from + (count - from) * eased));
      if (p < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [count, started]);

  return (
    <div className="relative inline-flex items-center gap-3.5 rounded-2xl border border-slate-700/80 bg-gradient-to-br from-slate-900 to-slate-950 py-2.5 pl-2.5 pr-5 shadow-lg shadow-black/20">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 text-slate-950 shadow-md shadow-amber-500/20">
        <Users size={20} strokeWidth={2.4} />
      </span>
      <span className="flex flex-col leading-none">
        <small className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.14em] text-slate-400">
          <span className="relative flex h-1.5 w-1.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75 motion-reduce:hidden" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
          </span>
          {label}
        </small>
        <strong className="mt-1.5 font-heading text-xl font-black tabular-nums tracking-tight text-white" aria-live="polite">
          {shown.toLocaleString('en-IN')}
          <span className="text-amber-400">+</span>
        </strong>
      </span>
    </div>
  );
}

export default function Footer() {
  const pathname = usePathname();
  const { t } = useTranslation();
  const [visitorsCount, setVisitorsCount] = useState<number | null>(null);
  const [footerCustomPages, setFooterCustomPages] = useState<any[]>([]);
  const [siteSettings, setSiteSettings] = useState<any>({});

  const isPortal =
    pathname.startsWith('/student') ||
    pathname.startsWith('/faculty') ||
    pathname.startsWith('/admin') ||
    pathname.startsWith('/lms') ||
    pathname.includes('/attempt');

  useEffect(() => {
    if (isPortal) return;

    db.getCustomPages(true).then(pages => {
      if (pages) setFooterCustomPages(pages.filter(p => p.showLocation === 'FOOTER'));
    });

    db.getSettings().then(s => {
      if (s) {
        setSiteSettings(s);
        if (typeof s.visitorsCount === 'number') {
          setVisitorsCount(Math.max(2000, s.visitorsCount));
        }
      }
    });

    const incrementVisitors = async () => {
      try {
        const count = await db.incrementVisitorCount();
        if (count !== null) {
          setVisitorsCount(Math.max(1000, count));
        }
      } catch {
        // Ignore visitor count increment failure
      }
    };

    incrementVisitors();
  }, [isPortal]);

  if (isPortal) return null;

  const phone = siteSettings?.contactPhone || '+91 97099 92093';
  const email = siteSettings?.contactEmail || 'enquiry@finalattemptias.com';
  const address = siteSettings?.contactAddress || 'Boring Road Crossing, Patna, Bihar – 800001';

  return (
    <footer className="relative overflow-hidden border-t border-slate-800/80 bg-[#0B1120] text-slate-200 pt-16 pb-8 font-sans">

      {/* Decorative Glow Elements */}
      <div className="absolute -left-20 top-0 h-96 w-96 rounded-full bg-amber-500/10 blur-[130px] pointer-events-none" />
      <div className="absolute right-0 bottom-0 h-96 w-96 rounded-full bg-blue-600/10 blur-[140px] pointer-events-none" />
      <div className="absolute left-1/2 top-0 h-px w-full -translate-x-1/2 bg-gradient-to-r from-transparent via-amber-500/40 to-transparent" />

      <div className="relative z-10 mx-auto max-w-screen-2xl px-5 sm:px-8 lg:px-12">

        {/* Top Newsletter / CTA Banner Banner */}
        <div className="mb-14 rounded-3xl border border-slate-800 bg-gradient-to-r from-slate-900 via-[#0F172A] to-slate-900 p-6 sm:p-8 md:p-10 shadow-2xl relative overflow-hidden">
          <div className="absolute -right-10 -bottom-10 w-60 h-60 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />
          <div className="flex flex-col lg:flex-row items-center justify-between gap-6 relative z-10">
            <div className="space-y-2 text-center lg:text-left">
              <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-400 text-xs font-extrabold uppercase tracking-widest">
                <Sparkles className="w-3.5 h-3.5" /> {t('footer.startPreparingToday')}
              </span>
              <h2 className="text-2xl sm:text-3xl font-heading font-black text-white tracking-tight">
                {t('footer.readyBPSC')}
              </h2>
              <p className="text-sm text-slate-300 max-w-xl leading-relaxed">
                {t('footer.joinPatna')}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 shrink-0">
              <Link
                href="/contact?enquiry=enroll"
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm transition-all shadow-lg hover:shadow-amber-500/30 hover:scale-[1.02] active:scale-100"
              >
                <span>{t('footer.enrollInBatch')}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <a
                href={`tel:${phone.replace(/\s+/g, '')}`}
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl border border-slate-700 bg-slate-800/80 hover:bg-slate-800 text-white font-bold text-sm transition-all hover:border-slate-600"
              >
                <PhoneCall className="w-4 h-4 text-amber-400" />
                <span>{t('footer.callUsNow')}</span>
              </a>
            </div>
          </div>
        </div>

        {/* Main Footer Links & Information Grid */}
        <div className="grid gap-10 sm:gap-12 grid-cols-1 md:grid-cols-2 lg:grid-cols-12 mb-14">

          {/* Brand & About Column */}
          <div className="space-y-6 lg:col-span-4">
            <Link href="/" className="inline-flex items-center">
              <Image
                src="/lightlogofull.png"
                alt="Final Attempt"
                width={2693}
                height={401}
                sizes="(min-width: 640px) 430px, 376px"
                className="h-14 sm:h-16 w-auto object-contain"
              />
            </Link>

            <p className="text-sm leading-relaxed text-slate-300 font-medium">
              {t('footer.aboutText')}
            </p>

            {/* Official Mobile App Download Button */}
            <div className="pt-1">
              <a
                href="https://play.google.com/store/apps/details?id=com.nighwantech.finalattempt"
                target="_blank"
                rel="noopener noreferrer"
                className="group inline-flex items-center gap-3.5 px-4 py-2.5 rounded-2xl bg-black hover:bg-neutral-950 border border-neutral-700/80 hover:border-amber-400/80 transition-all duration-300 shadow-xl hover:scale-[1.02] active:scale-100"
              >
                <div className="w-8 h-8 flex items-center justify-center shrink-0">
                  <svg className="w-7 h-7 group-hover:scale-110 transition-transform" viewBox="0 0 512 512" aria-hidden="true">
                    <path fill="#00D2FF" d="M47.7 20.3c-7.3 7.8-11.7 19.3-11.7 34v403.4c0 14.7 4.4 26.2 11.7 34l1.9 1.8 225.8-225.8v-5.4L49.6 18.5l-1.9 1.8z" />
                    <path fill="#00E676" d="M351.4 330.4l-75.9-75.9v-5.4l75.9-75.9 1.8 1 89.8 51.1c25.6 14.5 25.6 38.4 0 53l-89.8 51.1-1.8 1.1z" />
                    <path fill="#FF3D00" d="M353.2 329.4L275.5 251.7 47.7 479.5c8.4 8.9 22.3 10 37.8 1.2l267.7-151.3z" />
                    <path fill="#FFD600" d="M353.2 178.6L85.5 27.3C70 18.5 56.1 19.6 47.7 28.5l227.8 227.8 77.7-77.7z" />
                  </svg>
                </div>
                <div className="text-left font-sans">
                  <span className="text-[10px] uppercase font-bold tracking-widest text-neutral-400 block leading-none">
                    GET IT ON
                  </span>
                  <span className="text-sm font-extrabold text-white tracking-wide leading-tight block mt-0.5">
                    Google Play
                  </span>
                </div>
              </a>
            </div>

            {/* Social Media Channels */}
            <div className="pt-2">
              <p className="text-xs uppercase font-extrabold tracking-widest text-slate-400 mb-3">
                {t('footer.connectWithUs')}
              </p>
              <div className="flex flex-wrap gap-3">
                <a
                  href="https://www.facebook.com/finalattemptofficial"
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Facebook"
                  className="group flex h-10 w-10 items-center justify-center rounded-xl border border-blue-500/30 bg-blue-500/10 text-blue-400 transition-all duration-300 hover:scale-110 hover:bg-[#1877F2] hover:text-white"
                >
                  <FaFacebookF size={16} />
                </a>

                <a
                  href="https://www.instagram.com/finalattempt_official"
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Instagram"
                  className="group flex h-10 w-10 items-center justify-center rounded-xl border border-pink-500/30 bg-pink-500/10 text-pink-400 transition-all duration-300 hover:scale-110 hover:bg-gradient-to-br hover:from-[#FEDA75] hover:via-[#E1306C] hover:to-[#833AB4] hover:text-white"
                >
                  <FaInstagram size={16} />
                </a>

                <a
                  href="https://www.youtube.com/@FinalAttemptOfficial"
                  target="_blank"
                  rel="noreferrer"
                  aria-label="YouTube"
                  className="group flex h-10 w-10 items-center justify-center rounded-xl border border-red-500/30 bg-red-500/10 text-red-400 transition-all duration-300 hover:scale-110 hover:bg-[#FF0000] hover:text-white"
                >
                  <FaYoutube size={18} />
                </a>

                <a
                  href="https://t.me/Finalattemptofficial"
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Telegram"
                  className="group flex h-10 w-10 items-center justify-center rounded-xl border border-sky-500/30 bg-sky-500/10 text-sky-400 transition-all duration-300 hover:scale-110 hover:bg-[#229ED9] hover:text-white"
                >
                  <FaTelegramPlane size={16} />
                </a>
              </div>
            </div>
          </div>

          {/* Quick Navigation Links */}
          <div className="lg:col-span-2 sm:col-span-1">
            <h3 className="mb-5 text-base font-extrabold uppercase tracking-widest text-white border-l-2 border-amber-500 pl-3">
              {t('footer.quickLinks')}
            </h3>

            <ul className="space-y-3.5 text-base font-bold">
              {[
                { labelKey: 'footer.home',           href: '/' },
                { labelKey: 'footer.aboutUs',        href: '/about' },
                { labelKey: 'footer.coursesLink',    href: '/courses' },
                { labelKey: 'footer.currentAffairs', href: '/current-affairs' },
                { labelKey: 'footer.resources',      href: '/downloads' },
                { labelKey: 'footer.trackOrder', href: '/track-order' },
                { labelKey: 'footer.syllabusStrategy', href: '/syllabus-strategy' },
                { labelKey: 'footer.blogsNews',      href: '/blog' },
              ].map((item) => (
                <li key={item.labelKey}>
                  <Link
                    href={item.href}
                    className="group flex items-center text-slate-200 transition-colors duration-200 hover:text-amber-400"
                  >
                    <ChevronRight className="mr-1.5 h-4 w-4 text-slate-400 transition-transform duration-200 group-hover:translate-x-1 group-hover:text-amber-400" />
                    {t(item.labelKey)}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Core Programs Column */}
          <div className="lg:col-span-2 sm:col-span-1">
            <h3 className="mb-5 text-base font-extrabold uppercase tracking-widest text-white border-l-2 border-amber-500 pl-3">
              {t('footer.coursesAndBatches')}
            </h3>

            <ul className="space-y-3.5 text-base font-bold">
              {[
                { labelKey: 'footer.bpscFoundation',   href: '/courses?category=Foundation' },
                { labelKey: 'footer.bpscPrelims',      href: '/courses?category=Prelims' },
                { labelKey: 'footer.prelimsTestSeries',href: '/test-series?stage=PRELIMS' },
                { labelKey: 'footer.mainsTestSeries',  href: '/test-series?stage=MAINS' },
                { labelKey: 'footer.officialPYQ',      href: '/downloads/pyq' },
              ].map((program) => (
                <li key={program.labelKey}>
                  <Link
                    href={program.href}
                    className="group flex items-center text-slate-200 transition-colors duration-200 hover:text-amber-400"
                  >
                    <ChevronRight className="mr-1.5 h-4 w-4 text-slate-400 transition-transform duration-200 group-hover:translate-x-1 group-hover:text-amber-400" />
                    {t(program.labelKey)}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Contact Details Card */}
          <div className="lg:col-span-4">
            <h3 className="mb-5 text-sm font-extrabold uppercase tracking-widest text-white border-l-2 border-amber-500 pl-3">
              {t('footer.headOfficeContact')}
            </h3>

            <div className="w-full rounded-2xl border border-slate-800 bg-slate-900/90 p-5 space-y-4 shadow-xl">
              <div className="flex items-start gap-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400">
                  <PhoneCall size={18} />
                </div>
                <div>
                  <p className="text-[11px] font-extrabold uppercase tracking-widest text-slate-400">
                    {t('footer.admissionHelpline')}
                  </p>
                  <a
                    href={`tel:${phone.replace(/\s+/g, '')}`}
                    className="mt-0.5 block text-sm font-bold text-white transition-colors hover:text-amber-400"
                  >
                    {phone}
                  </a>
                </div>
              </div>

              <div className="flex items-start gap-3.5 border-t border-slate-800/80 pt-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400">
                  <Mail size={18} />
                </div>
                <div>
                  <p className="text-[11px] font-extrabold uppercase tracking-widest text-slate-400">
                    {t('footer.officialEmail')}
                  </p>
                  <a
                    href={`mailto:${email}`}
                    className="mt-0.5 block text-sm font-bold text-white transition-colors hover:text-amber-400 break-all"
                  >
                    {email}
                  </a>
                </div>
              </div>

              <div className="flex items-start gap-3.5 border-t border-slate-800/80 pt-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400">
                  <MapPin size={18} />
                </div>
                <div>
                  <p className="text-[11px] font-extrabold uppercase tracking-widest text-slate-400">
                    {t('footer.location')}
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-slate-300 leading-snug">
                    {address}
                  </p>
                </div>
              </div>
            </div>
          </div>

        </div>

        {/* Bottom Legal & Copyright Bar */}
        <div className="relative border-t border-slate-800/80 pt-8">

          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">

            {/* Copyright & Legal Links */}
            <div className="space-y-3 text-center lg:text-left">
              <p className="text-sm font-medium text-slate-300">
                © {new Date().getFullYear()} <span className="font-extrabold text-white">Final Attempt</span>. {t('footer.allRightsReserved')}
              </p>

              <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs font-bold text-slate-300 lg:justify-start">
                <Link href="/privacy-policy" className="hover:text-amber-400 transition-colors">
                  {t('footer.privacyPolicy')}
                </Link>
                <span className="text-slate-700">•</span>
                <Link href="/terms" className="hover:text-amber-400 transition-colors">
                  {t('footer.termsConditions')}
                </Link>
                <span className="text-slate-700">•</span>
                <Link href="/refund-policy" className="hover:text-amber-400 transition-colors">
                  {t('footer.refundPolicy')}
                </Link>
                <span className="text-slate-700">•</span>
                <Link href="/disclaimer" className="hover:text-amber-400 transition-colors">
                  {t('footer.disclaimer')}
                </Link>

                {footerCustomPages.map(p => (
                  <span key={p.id} className="flex items-center gap-x-4">
                    <span className="text-slate-700">•</span>
                    <Link href={`/page/${p.slug}`} className="hover:text-amber-400 transition-colors">
                      {p.title}
                    </Link>
                  </span>
                ))}
              </div>
            </div>

            {/* Visitor Counter & Developer Credits */}
            <div className="flex flex-wrap items-center justify-center gap-4 lg:justify-end">

              {/* Website visitor counter */}
              {visitorsCount !== null && <VisitorCounter count={visitorsCount} label={t('footer.liveVisitorCounter')} />}

              {/* Developer Credit */}
              <a
                href="https://nighwantech.com"
                target="_blank"
                rel="noreferrer"
                className="group inline-flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900 px-4 py-2.5 text-xs text-slate-300 transition-all duration-300 hover:border-amber-500/40 hover:bg-slate-800 hover:text-white"
              >
                <span className="h-2 w-2 rounded-full bg-amber-400 group-hover:animate-pulse" />
                <span>{t('footer.designedBy')}</span>
                <span className="font-extrabold text-white group-hover:text-amber-400">
                  Nighwan Technology Pvt. Ltd.
                </span>
              </a>

            </div>

          </div>

        </div>

      </div>
    </footer>
  );
}

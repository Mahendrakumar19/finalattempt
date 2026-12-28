'use client';

// Home page: the two free daily-use tools, PYQ Samagra (previous year questions) and Orbit360 (current affairs),
// each with its live numbers and a clear way in.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import NextImage from 'next/image';
import { ArrowRight, ArrowUpRight, CalendarDays, CheckCircle2, Layers, Newspaper } from 'lucide-react';
import { useTranslation } from '@/context/LocaleContext';
import { getOrbitHome, getSamagraOverview } from '@/services/auth';

const TEXT = {
  en: {
    eyebrow: 'Free for every aspirant',
    heading: 'Two tools to use every day',
    sub: 'Previous year questions to practise, and the day’s current affairs to read. Both free.',
    samagra: {
      tag: 'PYQ Samagra',
      title: 'Every previous year question, by topic and year',
      body: 'Prelims questions of UPSC, BPSC, UPPSC and other state exams with official answers. Pick an option and see at once if you are right, or take a whole year paper against the clock.',
      points: ['Answer questions one by one', 'Full year papers as timed tests', 'Topics asked most often'],
      cta: 'Open PYQ Samagra',
      questions: 'questions', papers: 'year papers', topics: 'micro-topics',
    },
    orbit: {
      tag: 'Orbit360',
      title: 'The day’s current affairs, ready for the exam',
      body: 'Every morning’s news explained for Prelims and Mains: why it is in the news, the background, the key facts, and a quiz on the day’s stories.',
      points: ['A new edition every day', 'For UPSC and state PCS', 'In English and Hindi'],
      cta: 'Read on Orbit360',
      today: 'stories today', latest: 'Latest edition',
    },
  },
  hi: {
    eyebrow: 'हर अभ्यर्थी के लिए निःशुल्क',
    heading: 'रोज़ काम आने वाले दो साधन',
    sub: 'अभ्यास के लिए पिछले वर्षों के प्रश्न, और पढ़ने के लिए दिन की समसामयिकी। दोनों निःशुल्क।',
    samagra: {
      tag: 'PYQ समग्र',
      title: 'पिछले वर्षों का हर प्रश्न, टॉपिक और वर्ष के अनुसार',
      body: 'यूपीएससी, बीपीएससी, यूपीपीएससी और अन्य राज्य परीक्षाओं के प्रारंभिक परीक्षा के प्रश्न, आधिकारिक उत्तरों के साथ। विकल्प चुनें और तुरंत जानें कि उत्तर सही है या नहीं, या पूरे वर्ष का प्रश्न पत्र समय के साथ हल करें।',
      points: ['प्रश्नों को एक-एक करके हल करें', 'पूरे वर्ष के प्रश्न पत्र, समयबद्ध टेस्ट के रूप में', 'सबसे अधिक पूछे गए टॉपिक'],
      cta: 'PYQ समग्र खोलें',
      questions: 'प्रश्न', papers: 'वर्ष के प्रश्न पत्र', topics: 'सूक्ष्म टॉपिक',
    },
    orbit: {
      tag: 'Orbit360',
      title: 'दिन की समसामयिकी, परीक्षा के अनुसार',
      body: 'हर सुबह की ख़बरें प्रारंभिक और मुख्य परीक्षा के लिए समझाई हुई: ख़बर में क्यों है, पृष्ठभूमि, मुख्य तथ्य, और दिन की ख़बरों पर एक क्विज़।',
      points: ['हर दिन नया अंक', 'यूपीएससी और राज्य पीसीएस के लिए', 'हिंदी और अंग्रेज़ी में'],
      cta: 'Orbit360 पर पढ़ें',
      today: 'ख़बरें आज', latest: 'नवीनतम अंक',
    },
  },
} as const;

interface SamagraNums { total: number; papers: number; topics: number }
interface OrbitDay { date: string; count: number; headline: string | null }

export default function FreeToolsShowcase() {
  const { locale } = useTranslation();
  const lang = locale === 'hi' ? 'hi' : 'en';
  const t = TEXT[lang];
  const [samagra, setSamagra] = useState<SamagraNums | null>(null);
  const [orbit, setOrbit] = useState<OrbitDay | null>(null);

  useEffect(() => {
    let off = false;
    getSamagraOverview(null).then(r => {
      if (!off && r.success && r.data) setSamagra({ total: r.data.total || 0, papers: (r.data.papers || []).length, topics: r.data.topicCount || 0 });
    }).catch(() => {});
    return () => { off = true; };
  }, []);

  useEffect(() => {
    let off = false;
    getOrbitHome(lang).then(r => {
      const day = r.success ? r.data?.today : null;
      if (!off && day?.date) setOrbit({ date: day.date, count: Number(day.count) || 0, headline: day.articles?.[0]?.title || null });
    }).catch(() => {});
    return () => { off = true; };
  }, [lang]);

  const orbitUrl = lang === 'hi' ? 'https://orbit360.in/hi' : 'https://orbit360.in';
  const dateLabel = orbit ? new Intl.DateTimeFormat(lang === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' }).format(new Date(`${orbit.date}T12:00:00+05:30`)) : '';
  const samagraStats = samagra && samagra.total > 0
    ? [{ n: samagra.total, label: t.samagra.questions }, { n: samagra.papers, label: t.samagra.papers }, { n: samagra.topics, label: t.samagra.topics }]
    : null;

  return (
    <section className="max-w-8xl mx-auto w-full px-4 sm:px-6 lg:px-8 pb-12 sm:pb-20">
      <div className="mb-6 sm:mb-8 max-w-2xl">
        <p className="text-[11px] font-black uppercase tracking-[0.18em] text-amber-600">{t.eyebrow}</p>
        <h2 className="mt-1.5 text-2xl sm:text-3xl font-heading font-black tracking-tight text-[var(--text-color)]">{t.heading}</h2>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">{t.sub}</p>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* PYQ Samagra: dark card with a faint field of years */}
        <Link href="/pyq-samagra" className="group relative overflow-hidden rounded-3xl bg-slate-950 text-white border border-white/10 p-6 sm:p-8 flex flex-col shadow-lg hover:shadow-xl transition-shadow focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-500">
          <div aria-hidden className="pointer-events-none absolute inset-0 opacity-[0.06] font-heading font-black text-5xl leading-none text-amber-400 flex flex-wrap gap-x-8 gap-y-1 p-4 rotate-[-6deg] scale-110 select-none">
            {Array.from({ length: 24 }, (_, i) => <span key={i}>{2026 - (i % 14)}</span>)}
          </div>
          <div aria-hidden className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-amber-500/20 blur-3xl" />
          <div className="relative flex-1 flex flex-col">
            <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-amber-500/15 border border-amber-400/30 px-3 py-1 text-[11px] font-black uppercase tracking-wider text-amber-300">
              <Layers className="w-3.5 h-3.5" />{t.samagra.tag}
            </span>
            <h3 className="mt-4 text-xl sm:text-2xl font-heading font-black leading-snug">{t.samagra.title}</h3>
            <p className="mt-2 text-sm text-slate-300 leading-relaxed">{t.samagra.body}</p>
            <ul className="mt-4 space-y-1.5">
              {t.samagra.points.map(p => <li key={p} className="flex items-center gap-2 text-sm text-slate-200"><CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" />{p}</li>)}
            </ul>
            {samagraStats && (
              <div className="mt-5 flex flex-wrap gap-6">
                {samagraStats.map(s => (
                  <div key={s.label}>
                    <div className="font-heading font-black text-2xl text-amber-400 tabular-nums">{s.n.toLocaleString('en-IN')}</div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{s.label}</div>
                  </div>
                ))}
              </div>
            )}
            <span className="mt-6 sm:mt-auto sm:pt-6 inline-flex w-fit items-center gap-2 rounded-2xl bg-amber-500 group-hover:bg-amber-400 px-5 py-3 text-sm font-black text-slate-950 transition-colors">
              {t.samagra.cta}<ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
            </span>
          </div>
        </Link>

        {/* Orbit360: light card in its own orange, with today's edition */}
        <a href={orbitUrl} target="_blank" rel="noopener" className="group relative overflow-hidden rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] p-6 sm:p-8 flex flex-col shadow-sm hover:shadow-lg hover:border-[#F28C00]/50 transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#F28C00]">
          <div aria-hidden className="pointer-events-none absolute -right-16 -bottom-16 h-64 w-64 rounded-full border-[18px] border-[#F28C00]/10" />
          <div aria-hidden className="pointer-events-none absolute -right-4 -bottom-4 h-40 w-40 rounded-full border-[10px] border-[#F28C00]/10" />
          <div className="relative flex-1 flex flex-col">
            <div className="flex items-center gap-2.5">
              <NextImage src="/fa-logo-mark.png" alt="" width={34} height={34} className="w-8 h-8 rounded-full object-cover bg-white p-0.5 border border-[var(--card-border)]" />
              <span className="text-sm font-black tracking-wide text-[#F28C00]">ORBIT 360°</span>
              <ArrowUpRight className="w-4 h-4 text-[#F28C00] opacity-60 group-hover:opacity-100 transition-opacity" />
            </div>
            <h3 className="mt-4 text-xl sm:text-2xl font-heading font-black leading-snug text-[var(--text-color)]">{t.orbit.title}</h3>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400 leading-relaxed">{t.orbit.body}</p>
            <ul className="mt-4 space-y-1.5">
              {t.orbit.points.map(p => <li key={p} className="flex items-center gap-2 text-sm text-[var(--text-color)]"><CheckCircle2 className="w-4 h-4 text-[#F28C00] shrink-0" />{p}</li>)}
            </ul>
            {orbit && (
              <div className="mt-5 rounded-2xl bg-[#F28C00]/[0.07] border border-[#F28C00]/20 p-4">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-bold text-[#C26F00] dark:text-[#F5A440]">
                  <span className="inline-flex items-center gap-1.5"><CalendarDays className="w-3.5 h-3.5" />{t.orbit.latest}: {dateLabel}</span>
                  {orbit.count > 0 && <span className="inline-flex items-center gap-1.5"><Newspaper className="w-3.5 h-3.5" />{orbit.count} {t.orbit.today}</span>}
                </div>
                {orbit.headline && <p className="mt-2 text-sm font-semibold text-[var(--text-color)] line-clamp-2">{orbit.headline}</p>}
              </div>
            )}
            <span className="mt-6 sm:mt-auto sm:pt-6 inline-flex w-fit items-center gap-2 rounded-2xl bg-[#F28C00] group-hover:bg-[#E07F00] px-5 py-3 text-sm font-black text-white transition-colors">
              {t.orbit.cta}<ArrowUpRight className="w-4 h-4" />
            </span>
          </div>
        </a>
      </div>
    </section>
  );
}

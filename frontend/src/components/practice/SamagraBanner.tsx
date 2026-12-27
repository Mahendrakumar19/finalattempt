'use client';

// PYQ Samagra invitation for the previous year papers page: live numbers and a way into each part of Samagra.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, BarChart3, CalendarRange, CheckCircle2, Flame, Layers } from 'lucide-react';
import { useTranslation } from '@/context/LocaleContext';
import { getSamagraOverview } from '@/services/auth';

interface Numbers { total: number; papers: number; topics: number }

const TEXT = {
  en: {
    tag: 'New · Free',
    title: 'Practise these papers question by question in PYQ Samagra',
    lead: 'Every Prelims question sorted by subject, topic and year, with the official answer. Pick an option and see at once if you are right, or take a whole year paper against the clock.',
    open: 'Open PYQ Samagra',
    questions: 'questions', papers: 'year papers', topics: 'micro-topics',
    soon: 'Questions are being added paper by paper.',
    links: [
      { tab: 'questions', label: 'Answer questions', icon: CheckCircle2 },
      { tab: 'papers', label: 'Full year papers', icon: CalendarRange },
      { tab: 'trends', label: 'Topic trends', icon: BarChart3 },
      { tab: 'hot', label: 'Most asked topics', icon: Flame },
    ],
  },
  hi: {
    tag: 'नया · निःशुल्क',
    title: 'PYQ समग्र में इन प्रश्न पत्रों का एक-एक प्रश्न हल करें',
    lead: 'प्रारंभिक परीक्षा के सभी प्रश्न विषय, टॉपिक और वर्ष के अनुसार, आधिकारिक उत्तर के साथ। विकल्प चुनें और तुरंत जानें कि उत्तर सही है या नहीं, या पूरे वर्ष का प्रश्न पत्र समय के साथ हल करें।',
    open: 'PYQ समग्र खोलें',
    questions: 'प्रश्न', papers: 'वर्ष के प्रश्न पत्र', topics: 'सूक्ष्म टॉपिक',
    soon: 'प्रश्न पत्र एक-एक करके जोड़े जा रहे हैं।',
    links: [
      { tab: 'questions', label: 'प्रश्न हल करें', icon: CheckCircle2 },
      { tab: 'papers', label: 'पूरे वर्ष के प्रश्न पत्र', icon: CalendarRange },
      { tab: 'trends', label: 'टॉपिक का रुझान', icon: BarChart3 },
      { tab: 'hot', label: 'सबसे अधिक पूछे गए टॉपिक', icon: Flame },
    ],
  },
} as const;

export default function SamagraBanner() {
  const { locale } = useTranslation();
  const t = TEXT[locale === 'hi' ? 'hi' : 'en'];
  const [nums, setNums] = useState<Numbers | null>(null);

  useEffect(() => {
    let off = false;
    getSamagraOverview(null)
      .then(r => {
        if (off || !r.success || !r.data) return;
        setNums({ total: r.data.total || 0, papers: (r.data.papers || []).length, topics: r.data.topicCount || 0 });
      })
      .catch(() => {});
    return () => { off = true; };
  }, []);

  const stats = nums && nums.total > 0
    ? [{ n: nums.total, label: t.questions }, { n: nums.papers, label: t.papers }, { n: nums.topics, label: t.topics }]
    : null;

  return (
    <section className="relative overflow-hidden rounded-3xl bg-slate-950 text-white border border-white/10 shadow-lg">
      <div aria-hidden className="pointer-events-none absolute -right-16 -top-20 h-72 w-72 rounded-full bg-amber-500/20 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute right-6 bottom-2 hidden md:block font-heading font-black text-[7rem] leading-none text-white/[0.04] select-none">PYQ</div>

      <div className="relative grid gap-8 p-6 sm:p-8 lg:grid-cols-[1.4fr_1fr] lg:items-center">
        <div className="space-y-4">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 border border-amber-400/30 px-3 py-1 text-[11px] font-black uppercase tracking-wider text-amber-300">
            <Layers className="w-3.5 h-3.5" /> {t.tag}
          </span>
          <h2 className="font-heading font-black text-2xl sm:text-3xl leading-tight">{t.title}</h2>
          <p className="text-sm text-slate-300 max-w-2xl leading-relaxed">{t.lead}</p>

          {stats ? (
            <div className="flex flex-wrap gap-6 pt-1">
              {stats.map(s => (
                <div key={s.label}>
                  <div className="font-heading font-black text-2xl text-amber-400">{s.n.toLocaleString('en-IN')}</div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{s.label}</div>
                </div>
              ))}
            </div>
          ) : nums ? (
            <p className="text-xs font-semibold text-slate-400">{t.soon}</p>
          ) : null}

          <Link href="/pyq-samagra"
            className="inline-flex items-center gap-2 rounded-2xl bg-amber-500 hover:bg-amber-400 px-5 py-3 text-sm font-black text-slate-950 transition-colors">
            {t.open} <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {t.links.map(({ tab, label, icon: Icon }) => (
            <Link key={tab} href={tab === 'questions' ? '/pyq-samagra' : `/pyq-samagra?tab=${tab}`}
              className="group rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 hover:border-amber-400/40 p-4 transition-colors">
              <Icon className="w-5 h-5 text-amber-400 mb-3" />
              <div className="text-sm font-bold leading-snug flex items-center justify-between gap-2">
                {label}
                <ArrowRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-amber-400 transition-colors shrink-0" />
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

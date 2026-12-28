'use client';

// The two free daily-use tools as large poster cards: PYQ Samagra (navy, answer sheet) and Orbit360 (orange, globe).
// Used on the home page side by side, and one at a time where a single tool is advertised.

import Link from 'next/link';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { useTranslation } from '@/context/LocaleContext';

const TEXT = {
  en: {
    heading: 'Two free tools to use every day',
    samagra: {
      title: 'PYQ Samagra',
      body: 'Previous year questions of UPSC, BPSC, UPPSC and other state exams, with official answers.',
      cta: 'Open PYQ Samagra',
      points: ['Question by question', 'Timed year papers', 'Most asked topics'],
    },
    orbit: {
      title: 'Orbit 360°',
      body: 'The day’s current affairs explained for Prelims and Mains, with a quiz on the day’s stories.',
      cta: 'Read on Orbit360',
      points: ['New edition every day', 'UPSC and state PCS', 'English and Hindi'],
    },
  },
  hi: {
    heading: 'रोज़ काम आने वाले दो निःशुल्क साधन',
    samagra: {
      title: 'PYQ समग्र',
      body: 'यूपीएससी, बीपीएससी, यूपीपीएससी और अन्य राज्य परीक्षाओं के पिछले वर्षों के प्रश्न, आधिकारिक उत्तरों के साथ।',
      cta: 'PYQ समग्र खोलें',
      points: ['एक-एक प्रश्न हल करें', 'समयबद्ध वर्ष प्रश्न पत्र', 'सबसे अधिक पूछे गए टॉपिक'],
    },
    orbit: {
      title: 'Orbit 360°',
      body: 'दिन की समसामयिकी प्रारंभिक और मुख्य परीक्षा के लिए समझाई हुई, दिन की ख़बरों पर क्विज़ के साथ।',
      cta: 'Orbit360 पर पढ़ें',
      points: ['हर दिन नया अंक', 'यूपीएससी और राज्य पीसीएस', 'हिंदी और अंग्रेज़ी'],
    },
  },
} as const;

function useLang() {
  const { locale } = useTranslation();
  return locale === 'hi' ? 'hi' : 'en';
}

export function FreeToolsHeading({ className = '' }: { className?: string }) {
  const t = TEXT[useLang()];
  return <h2 className={`font-heading font-black tracking-tight text-2xl sm:text-4xl text-[#0E1538] dark:text-white ${className}`}>{t.heading}</h2>;
}

const card = 'group relative overflow-hidden rounded-[2rem] flex flex-col shadow-lg hover:shadow-2xl hover:-translate-y-0.5 transition-all duration-300 focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2';

function Points({ items, className }: { items: readonly string[]; className: string }) {
  return (
    <ul className={`relative grid grid-cols-3 gap-3 px-6 sm:px-10 py-4 sm:py-5 text-[12px] sm:text-[15px] font-medium leading-snug ${className}`}>
      {items.map(p => <li key={p}>{p}</li>)}
    </ul>
  );
}

export function SamagraCard({ className = '' }: { className?: string }) {
  const t = TEXT[useLang()].samagra;
  return (
    <Link href="/pyq-samagra" className={`${card} bg-gradient-to-b from-[#0D1435] to-[#16215E] text-white focus-visible:outline-[#FF9F1C] ${className}`}>
      <div className="relative px-6 sm:px-10 pt-8 sm:pt-12">
        <h3 className="font-heading font-black tracking-tight leading-[0.95] text-5xl sm:text-6xl xl:text-7xl">{t.title}</h3>
        <p className="mt-4 sm:mt-5 max-w-md text-[15px] sm:text-base text-[#C9D0F0] leading-relaxed">{t.body}</p>
        <span className="mt-6 inline-flex items-center gap-2.5 rounded-full bg-[#FF9F1C] group-hover:bg-[#FFB040] px-6 py-3.5 text-[15px] font-bold text-[#0E1538] transition-colors">
          {t.cta}<ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
        </span>
      </div>
      <div className="relative flex-1 min-h-[180px] sm:min-h-[230px] flex items-end justify-center mt-6">
        <AnswerSheet />
      </div>
      <Points items={t.points} className="bg-[#0B1130] text-white" />
    </Link>
  );
}

export function OrbitCard({ className = '' }: { className?: string }) {
  const lang = useLang();
  const t = TEXT[lang].orbit;
  return (
    <a href={lang === 'hi' ? 'https://orbit360.in/hi' : 'https://orbit360.in'} target="_blank" rel="noopener"
      className={`${card} bg-gradient-to-b from-[#FF9F1C] to-[#FFC45E] text-[#0E1538] focus-visible:outline-[#0E1538] ${className}`}>
      <div className="relative px-6 sm:px-10 pt-8 sm:pt-12">
        <h3 className="font-heading font-black tracking-tight leading-[0.95] text-5xl sm:text-6xl xl:text-7xl">{t.title}</h3>
        <p className="mt-4 sm:mt-5 max-w-md text-[15px] sm:text-base text-[#1E2550] leading-relaxed">{t.body}</p>
        <span className="mt-6 inline-flex items-center gap-2.5 rounded-full bg-[#0E1538] group-hover:bg-[#1B2566] px-6 py-3.5 text-[15px] font-bold text-white transition-colors">
          {t.cta}<ArrowUpRight className="w-4 h-4 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 transition-transform" />
        </span>
      </div>
      <div className="relative flex-1 min-h-[180px] sm:min-h-[230px] flex items-end justify-center mt-2">
        <OrbitGlobe />
      </div>
      <Points items={t.points} className="bg-[#FFD68C] text-[#0E1538]" />
    </a>
  );
}

/** An answer sheet with marked options and a pencil, standing on the card's bottom edge. */
function AnswerSheet() {
  const rows = [1, 2, 3, 4, 5];
  const filled: Record<number, number> = { 1: 1, 2: 0 };
  return (
    <svg viewBox="0 0 560 300" className="w-full max-w-[520px] h-auto block" aria-hidden>
      <path d="M78 300 L52 78 Q50 62 66 58 L150 36 L150 300 Z" fill="#4A5BB0" />
      <path d="M482 300 L508 86 Q510 70 494 66 L410 44 L410 300 Z" fill="#6E82CF" />
      <rect x="148" y="8" width="264" height="320" rx="16" fill="#fff" />
      <rect x="178" y="38" width="116" height="12" rx="6" fill="#0E1538" />
      <rect x="178" y="62" width="166" height="7" rx="3.5" fill="#D5DAF0" />
      {rows.map((r, i) => {
        const y = 112 + i * 44;
        return (
          <g key={r}>
            <text x="186" y={y + 6} fontSize="17" fontWeight="600" fill="#0E1538" textAnchor="middle" fontFamily="system-ui, sans-serif">{r}</text>
            {[0, 1, 2, 3].map(c => {
              const cx = 222 + c * 46;
              const on = filled[r] === c;
              const pen = r === 3 && c === 3;
              return <circle key={c} cx={cx} cy={y} r="14" fill={on ? '#0E1538' : pen ? '#FF9F1C' : '#fff'} stroke={on ? '#0E1538' : pen ? '#FF9F1C' : '#B7BFE3'} strokeWidth="2.5" />;
            })}
          </g>
        );
      })}
      <g transform="translate(360 196) rotate(-36)">
        <path d="M0 0 L26 -10 L26 10 Z" fill="#FBD9A8" />
        <path d="M0 0 L9 -3.5 L9 3.5 Z" fill="#0E1538" />
        <rect x="26" y="-10" width="170" height="20" fill="#FFB547" />
        <rect x="26" y="0" width="170" height="10" fill="#F28C00" />
        <rect x="196" y="-10" width="18" height="20" fill="#D5DAF0" />
        <path d="M214 -10 h14 a10 10 0 0 1 0 20 h-14 Z" fill="#FF7A6B" />
      </g>
    </svg>
  );
}

/** A globe with an orbit ring carrying a news page, a calendar and a tick. */
function OrbitGlobe() {
  return (
    <svg viewBox="0 0 560 300" className="w-full max-w-[540px] h-auto block" aria-hidden>
      <defs>
        <clipPath id="ftc-globe"><circle cx="292" cy="190" r="108" /></clipPath>
        <clipPath id="ftc-front"><rect x="0" y="196" width="600" height="200" /></clipPath>
      </defs>
      {/* the rings: drawn whole behind the globe, then their near half again in front of it */}
      <g fill="none" stroke="#fff" transform="rotate(-11 292 196)">
        <ellipse cx="292" cy="196" rx="262" ry="80" strokeWidth="5" />
        <ellipse cx="292" cy="196" rx="206" ry="54" strokeWidth="7" />
      </g>
      <circle cx="292" cy="190" r="108" fill="#1B2670" />
      <g clipPath="url(#ftc-globe)" fill="none" stroke="#5367D1" strokeWidth="3">
        <circle cx="262" cy="176" r="104" fill="#2A3A9E" stroke="none" />
        <ellipse cx="292" cy="190" rx="36" ry="108" />
        <ellipse cx="292" cy="190" rx="76" ry="108" />
        <line x1="292" y1="80" x2="292" y2="300" />
        {[118, 154, 190, 226, 262].map(y => <line key={y} x1="180" y1={y} x2="404" y2={y - 12} />)}
      </g>
      <g fill="none" stroke="#fff" transform="rotate(-11 292 196)" clipPath="url(#ftc-front)">
        <ellipse cx="292" cy="196" rx="262" ry="80" strokeWidth="5" />
        <ellipse cx="292" cy="196" rx="206" ry="54" strokeWidth="7" />
      </g>
      {/* calendar */}
      <circle cx="424" cy="56" r="28" fill="#fff" />
      <rect x="410" y="44" width="28" height="26" rx="4" fill="none" stroke="#0E1538" strokeWidth="3" />
      <line x1="410" y1="53" x2="438" y2="53" stroke="#0E1538" strokeWidth="3" />
      <line x1="417" y1="39" x2="417" y2="47" stroke="#0E1538" strokeWidth="3" strokeLinecap="round" />
      <line x1="431" y1="39" x2="431" y2="47" stroke="#0E1538" strokeWidth="3" strokeLinecap="round" />
      {/* tick */}
      <circle cx="476" cy="168" r="32" fill="#0E1538" />
      <path d="M462 168 l10 10 l18 -20" fill="none" stroke="#FF9F1C" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      {/* news page */}
      <circle cx="78" cy="240" r="32" fill="#fff" />
      <rect x="62" y="225" width="32" height="30" rx="5" fill="none" stroke="#0E1538" strokeWidth="3" />
      {[234, 241, 248].map(y => <line key={y} x1="69" y1={y} x2="87" y2={y} stroke="#0E1538" strokeWidth="3" strokeLinecap="round" />)}
    </svg>
  );
}

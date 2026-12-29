'use client';

// The two free daily-use tools as large poster cards: PYQ Samagra (navy, answer sheet) and Orbit360 (orange, globe).
// Used on the home page side by side, and one at a time where a single tool is advertised.

import { useSyncExternalStore } from 'react';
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

const REDUCE = '(prefers-reduced-motion: reduce)';
const subscribeMotion = (cb: () => void) => {
  const m = window.matchMedia(REDUCE);
  m.addEventListener('change', cb);
  return () => m.removeEventListener('change', cb);
};
/** True when the drawings may move: the reader has not asked for reduced motion. Still on the server. */
function useMotion() {
  return useSyncExternalStore(subscribeMotion, () => !window.matchMedia(REDUCE).matches, () => false);
}

function useLang() {
  const { locale } = useTranslation();
  return locale === 'hi' ? 'hi' : 'en';
}

export function FreeToolsHeading({ className = '' }: { className?: string }) {
  const t = TEXT[useLang()];
  return <h2 className={`font-heading font-black tracking-tight text-2xl sm:text-3xl text-[#0E1538] dark:text-white ${className}`}>{t.heading}</h2>;
}

const card = 'group relative overflow-hidden rounded-[1.75rem] flex flex-col shadow-lg hover:shadow-2xl hover:-translate-y-0.5 transition-all duration-300 focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2';

function Points({ items, className }: { items: readonly string[]; className: string }) {
  return (
    <ul className={`relative grid grid-cols-3 gap-2 sm:gap-3 px-4 sm:px-8 py-2.5 sm:py-3.5 text-[11px] sm:text-[13.5px] font-medium leading-snug ${className}`}>
      {items.map(p => <li key={p}>{p}</li>)}
    </ul>
  );
}

/** Card body. Phones: title and text across the card, then the button beside a cropped drawing.
 * Wider screens: title, text and button, with the drawing under them. */
function Body({ title, body, bodyColor, cta, art }: { title: string; body: string; bodyColor: string; cta: React.ReactNode; art: React.ReactNode }) {
  return (
    <div className="relative px-4 sm:px-8 pt-5 sm:pt-8">
      <h3 className="font-heading font-black tracking-tight leading-[0.95] text-[1.9rem] sm:text-5xl">{title}</h3>
      <p className={`mt-2 sm:mt-3 max-w-sm text-[13px] sm:text-[15px] leading-snug sm:leading-relaxed ${bodyColor}`}>{body}</p>
      <div className="mt-2 sm:mt-0 flex items-end justify-between gap-2 sm:block">
        <div className="shrink-0 pb-4 sm:pb-0 sm:mt-5">{cta}</div>
        <div className="flex-1 min-w-0 max-w-[220px] sm:max-w-none sm:min-h-[160px] sm:mt-4 flex items-end justify-center sm:-mx-8">{art}</div>
      </div>
    </div>
  );
}

const pill = 'inline-flex items-center gap-1.5 sm:gap-2 whitespace-nowrap rounded-full px-4 sm:px-5 py-2 sm:py-2.5 text-[13px] sm:text-sm font-bold transition-colors';

export function SamagraCard({ className = '' }: { className?: string }) {
  const t = TEXT[useLang()].samagra;
  return (
    <Link href="/pyq-samagra" className={`${card} bg-gradient-to-b from-[#0D1435] to-[#16215E] text-white focus-visible:outline-[#FF9F1C] ${className}`}>
      <Body title={t.title} body={t.body} bodyColor="text-[#C9D0F0]" art={<AnswerSheet />}
        cta={<span className={`${pill} bg-[#FF9F1C] group-hover:bg-[#FFB040] text-[#0E1538]`}>{t.cta}<ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" /></span>} />
      <Points items={t.points} className="mt-auto bg-[#0B1130] text-white" />
    </Link>
  );
}

export function OrbitCard({ className = '' }: { className?: string }) {
  const lang = useLang();
  const t = TEXT[lang].orbit;
  return (
    <a href={lang === 'hi' ? 'https://orbit360.in/hi' : 'https://orbit360.in'} target="_blank" rel="noopener"
      className={`${card} bg-gradient-to-b from-[#FF9F1C] to-[#FFC45E] text-[#0E1538] focus-visible:outline-[#0E1538] ${className}`}>
      <Body title={t.title} body={t.body} bodyColor="text-[#1E2550]" art={<OrbitGlobe />}
        cta={<span className={`${pill} bg-[#0E1538] group-hover:bg-[#1B2566] text-white`}>{t.cta}<ArrowUpRight className="w-4 h-4 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 transition-transform" /></span>} />
      <Points items={t.points} className="mt-auto bg-[#FFD68C] text-[#0E1538]" />
    </a>
  );
}

/** An answer sheet whose options a pencil fills in one row after another, then starts again. */
const ANSWERS = [1, 0, 3, 2, 1]; // the option marked in each of the five rows
const LOOP = 10; // seconds for one pass over the sheet
const rowY = (i: number) => 112 + i * 44;
const colX = (c: number) => 222 + c * 46;
const arrive = (i: number) => 0.08 + 0.15 * i; // share of the loop at which the pencil reaches row i
const f = (n: number) => +n.toFixed(3);

function AnswerSheet() {
  const moving = useMotion();
  const rest = '392 196';
  const stops: [number, string][] = [[0, rest]];
  ANSWERS.forEach((c, i) => {
    const at = `${colX(c)} ${rowY(i)}`;
    stops.push([f(arrive(i)), at], [f(arrive(i) + 0.05), at]);
  });
  stops.push([0.85, rest], [1, rest]);
  return (
    <svg viewBox="0 0 560 300" preserveAspectRatio="xMidYMax slice" className="w-full h-[100px] sm:h-auto max-w-[380px] block" aria-hidden>
      <path d="M78 300 L52 78 Q50 62 66 58 L150 36 L150 300 Z" fill="#4A5BB0" />
      <path d="M482 300 L508 86 Q510 70 494 66 L410 44 L410 300 Z" fill="#6E82CF" />
      <rect x="148" y="8" width="264" height="320" rx="16" fill="#fff" />
      <rect x="178" y="38" width="116" height="12" rx="6" fill="#0E1538" />
      <rect x="178" y="62" width="166" height="7" rx="3.5" fill="#D5DAF0" />
      {ANSWERS.map((ans, i) => {
        const y = rowY(i);
        const t = arrive(i) + 0.03;
        return (
          <g key={i}>
            <text x="186" y={y + 6} fontSize="17" fontWeight="600" fill="#0E1538" textAnchor="middle" fontFamily="system-ui, sans-serif">{i + 1}</text>
            {[0, 1, 2, 3].map(c => <circle key={c} cx={colX(c)} cy={y} r="14" fill="#fff" stroke="#B7BFE3" strokeWidth="2.5" />)}
            {moving ? (
              <circle cx={colX(ans)} cy={y} r="15.5" fill="#0E1538" opacity="0">
                <animate attributeName="opacity" dur={`${LOOP}s`} repeatCount="indefinite"
                  values="0;0;1;1;0;0" keyTimes={`0;${f(t)};${f(t + 0.03)};0.9;0.96;1`} />
              </circle>
            ) : i < 3 && <circle cx={colX(ans)} cy={y} r="15.5" fill={i === 2 ? '#FF9F1C' : '#0E1538'} />}
          </g>
        );
      })}
      <g transform={moving ? undefined : 'translate(360 200)'}>
        {moving && (
          <animateTransform attributeName="transform" type="translate" dur={`${LOOP}s`} repeatCount="indefinite"
            calcMode="spline" values={stops.map(s => s[1]).join(';')} keyTimes={stops.map(s => s[0]).join(';')}
            keySplines={stops.slice(1).map(() => '0.45 0 0.25 1').join(';')} />
        )}
        <g transform="rotate(-36)">
          <path d="M0 0 L26 -10 L26 10 Z" fill="#FBD9A8" />
          <path d="M0 0 L9 -3.5 L9 3.5 Z" fill="#0E1538" />
          <rect x="26" y="-10" width="110" height="20" fill="#FFB547" />
          <rect x="26" y="0" width="110" height="10" fill="#F28C00" />
          <rect x="136" y="-10" width="16" height="20" fill="#D5DAF0" />
          <path d="M152 -10 h12 a10 10 0 0 1 0 20 h-12 Z" fill="#FF7A6B" />
        </g>
      </g>
    </svg>
  );
}

/** A globe turning under two rings, with dots going round the outer ring, as in the Orbit360 mark, and a news page,
 * a calendar and a tick floating on the rings. */
const RING = 'M30 196 A262 80 0 1 0 554 196 A262 80 0 1 0 30 196'; // near half first, then the far half

function OrbitGlobe() {
  const moving = useMotion();
  const meridians = [-216, -144, -72, 0, 72, 144, 216].map(dx => 292 + dx);
  const dot = (front: boolean, begin: string) => moving && (
    <circle r="7" fill="#0E1538">
      <animate attributeName="opacity" values={front ? '1;0' : '0;1'} keyTimes="0;0.5" calcMode="discrete" dur="9s" begin={begin} repeatCount="indefinite" />
      <animateMotion dur="9s" begin={begin} repeatCount="indefinite" path={RING} />
    </circle>
  );
  const bob = (dy: number, dur: string) => moving && (
    <animateTransform attributeName="transform" type="translate" values={`0 0;0 ${dy};0 0`} dur={dur} repeatCount="indefinite" calcMode="spline" keySplines="0.45 0 0.55 1;0.45 0 0.55 1" />
  );
  const rings = (clip?: string) => (
    <g fill="none" stroke="#fff" transform="rotate(-11 292 196)" clipPath={clip}>
      <ellipse cx="292" cy="196" rx="262" ry="80" strokeWidth="5" />
      <ellipse cx="292" cy="196" rx="206" ry="54" strokeWidth="7" />
    </g>
  );
  return (
    <svg viewBox="0 0 560 300" className="w-full h-auto max-w-[400px] block" aria-hidden>
      <defs>
        <clipPath id="ftc-globe"><circle cx="292" cy="190" r="108" /></clipPath>
        <clipPath id="ftc-front"><rect x="0" y="196" width="600" height="200" /></clipPath>
      </defs>
      {rings()}
      <g transform="rotate(-11 292 196)">{dot(false, '0s')}{dot(false, '-4.5s')}</g>
      <circle cx="292" cy="190" r="108" fill="#1B2670" />
      <g clipPath="url(#ftc-globe)">
        <circle cx="262" cy="176" r="104" fill="#2A3A9E" />
        <g fill="none" stroke="#5367D1" strokeWidth="3">
          <g>
            {moving && <animateTransform attributeName="transform" type="translate" values="0 0;72 0" dur="7s" repeatCount="indefinite" />}
            {meridians.map(x => <ellipse key={x} cx={x} cy="190" rx="30" ry="108" />)}
          </g>
          {[118, 154, 190, 226, 262].map(y => <line key={y} x1="180" y1={y} x2="404" y2={y - 12} />)}
        </g>
      </g>
      {rings('url(#ftc-front)')}
      <g transform="rotate(-11 292 196)">{dot(true, '0s')}{dot(true, '-4.5s')}</g>
      <g>{bob(-6, '4s')}
        <circle cx="424" cy="56" r="28" fill="#fff" />
        <rect x="410" y="44" width="28" height="26" rx="4" fill="none" stroke="#0E1538" strokeWidth="3" />
        <line x1="410" y1="53" x2="438" y2="53" stroke="#0E1538" strokeWidth="3" />
        <line x1="417" y1="39" x2="417" y2="47" stroke="#0E1538" strokeWidth="3" strokeLinecap="round" />
        <line x1="431" y1="39" x2="431" y2="47" stroke="#0E1538" strokeWidth="3" strokeLinecap="round" />
      </g>
      <g>{bob(5, '5s')}
        <circle cx="476" cy="168" r="32" fill="#0E1538" />
        <path d="M462 168 l10 10 l18 -20" fill="none" stroke="#FF9F1C" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <g>{bob(-5, '4.6s')}
        <circle cx="78" cy="240" r="32" fill="#fff" />
        <rect x="62" y="225" width="32" height="30" rx="5" fill="none" stroke="#0E1538" strokeWidth="3" />
        {[234, 241, 248].map(y => <line key={y} x1="69" y1={y} x2="87" y2={y} stroke="#0E1538" strokeWidth="3" strokeLinecap="round" />)}
      </g>
    </svg>
  );
}

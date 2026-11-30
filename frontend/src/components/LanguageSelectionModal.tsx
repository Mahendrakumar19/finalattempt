'use client';

/**
 * LanguageSelectionModal.tsx
 * Non-blocking language prompt shown on first visit (no NEXT_LOCALE cookie).
 *
 * Renders as a small bottom banner instead of a full-screen overlay so the
 * page stays readable and usable while the visitor decides. The browser's
 * preferred language is detected and highlighted as the suggested choice.
 *
 * - Choosing a language calls setLocale() → cookie is set → banner never returns.
 * - Dismissing (✕) keeps English and also sets the cookie.
 */

import { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import { useLocale } from '@/context/LocaleContext';
import type { Locale } from '@/i18n/index';

function detectBrowserLocale(): Locale {
  if (typeof navigator === 'undefined') return 'en';
  const langs = navigator.languages?.length ? navigator.languages : [navigator.language];
  return langs.some((l) => l?.toLowerCase().startsWith('hi')) ? 'hi' : 'en';
}

export default function LanguageSelectionModal() {
  const { isLocaleSelected, setLocale } = useLocale();
  const [visible, setVisible] = useState(false);
  const [animateOut, setAnimateOut] = useState(false);
  const [suggested, setSuggested] = useState<Locale>('en');

  useEffect(() => {
    if (!isLocaleSelected) {
      setSuggested(detectBrowserLocale());
      // Let the page paint first, then slide the banner in.
      const timer = setTimeout(() => setVisible(true), 600);
      return () => clearTimeout(timer);
    }
  }, [isLocaleSelected]);

  if (!visible) return null;

  const handleSelect = (lang: Locale) => {
    setAnimateOut(true);
    setTimeout(() => {
      setVisible(false);
      // English is already the rendered locale, so no reload is needed for it.
      setLocale(lang, lang === 'en');
    }, 250);
  };

  const btnBase =
    'px-4 py-2 rounded-xl text-sm font-bold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 cursor-pointer whitespace-nowrap';
  const primary = `${btnBase} bg-amber-500 hover:bg-amber-400 text-slate-950`;
  const secondary = `${btnBase} bg-white/10 hover:bg-white/20 text-white border border-white/15`;

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-labelledby="lang-banner-title"
      className={`fixed z-[60] bottom-4 left-4 right-4 sm:left-auto sm:right-6 sm:bottom-6 sm:max-w-md transition-all duration-300 ${
        animateOut ? 'opacity-0 translate-y-4' : 'opacity-100 translate-y-0 animate-[lang-banner-in_0.35s_ease-out]'
      }`}
    >
      <style>{`@keyframes lang-banner-in{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:translateY(0)}}`}</style>
      <div className="relative rounded-2xl border border-white/10 bg-slate-950/95 backdrop-blur-md shadow-2xl p-4 sm:p-5">
        <button
          type="button"
          onClick={() => handleSelect('en')}
          aria-label="Dismiss language prompt"
          className="absolute top-2.5 right-2.5 p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <p id="lang-banner-title" className="text-white font-bold text-base pr-8">
          Choose your language · <span lang="hi">अपनी भाषा चुनें</span>
        </p>
        <p className="mt-1 text-slate-300 text-sm leading-relaxed">
          You can change it anytime from the header.
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            id="lang-select-en"
            type="button"
            onClick={() => handleSelect('en')}
            className={suggested === 'en' ? primary : secondary}
          >
            English
          </button>
          <button
            id="lang-select-hi"
            type="button"
            lang="hi"
            onClick={() => handleSelect('hi')}
            className={suggested === 'hi' ? primary : secondary}
          >
            हिंदी
          </button>
        </div>
      </div>
    </div>
  );
}

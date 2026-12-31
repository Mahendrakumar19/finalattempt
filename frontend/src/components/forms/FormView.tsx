'use client';

// A form as students see it. The admin's preview uses the same component without sending anything.
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Loader2, Send } from 'lucide-react';
import { useLocale } from '@/context/LocaleContext';
import { useAuthStore } from '@/stores/authStore';
import { FormAnswer, FormAnswers, FormContent, FormQuestion, OTHER, visibleQuestions } from './types';

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000';
const TEXT = {
  en: {
    must: 'Required', choose: 'Choose an option', other: 'Other', otherHint: 'Write your answer', low: 'Poor', high: 'Excellent', scale: (n: number) => `${n} out of 5`, clear: 'Clear', many: 'You can choose more than one.',
    send: 'Submit', sending: 'Sending…', thanks: 'Thank you', saved: 'Your answers have been saved.', another: 'Fill the form again', home: 'Go to the home page', contact: 'Our team may contact you about your answers.', privacy: 'Privacy Policy',
    closed: 'This form is closed', closedNote: 'It no longer takes answers.',
    errors: {
      REQUIRED: 'Please answer this question.', OTHER: 'Write your answer for "Other".', RATING: 'Choose a rating from 1 to 5.', NUMBER: 'Enter a number.', DATE: 'Enter a valid date.', MOBILE: 'Enter a valid 10-digit mobile number.',
      EMAIL: 'Enter a valid email address.', LONG: 'This answer is too long.', ALREADY: 'This form was already filled with this mobile number.', EMPTY: 'Answer at least one question.', CLOSED: 'This form no longer takes answers.',
      MANY: 'Too many forms were sent from this connection. Please try again after some time.', CHANGED: 'This form was changed. Please open the page again.', FAILED: 'Your answers could not be sent. Please try again.',
    } as Record<string, string>,
  },
  hi: {
    must: 'आवश्यक', choose: 'एक विकल्प चुनें', other: 'अन्य', otherHint: 'अपना उत्तर लिखें', low: 'खराब', high: 'उत्कृष्ट', scale: (n: number) => `5 में से ${n}`, clear: 'हटाएँ', many: 'आप एक से अधिक चुन सकते हैं।',
    send: 'जमा करें', sending: 'भेजा जा रहा है…', thanks: 'धन्यवाद', saved: 'आपके उत्तर सहेज लिए गए हैं।', another: 'फ़ॉर्म फिर से भरें', home: 'मुख्य पृष्ठ पर जाएँ', contact: 'हमारी टीम आपके उत्तरों के संबंध में आपसे संपर्क कर सकती है।', privacy: 'गोपनीयता नीति',
    closed: 'यह फ़ॉर्म बंद है', closedNote: 'अब इसमें उत्तर नहीं लिए जा रहे हैं।',
    errors: {
      REQUIRED: 'कृपया इस प्रश्न का उत्तर दें।', OTHER: '"अन्य" के लिए अपना उत्तर लिखें।', RATING: '1 से 5 के बीच रेटिंग चुनें।', NUMBER: 'संख्या लिखें।', DATE: 'सही तिथि लिखें।', MOBILE: '10 अंकों का सही मोबाइल नंबर लिखें।',
      EMAIL: 'सही ईमेल पता लिखें।', LONG: 'यह उत्तर बहुत लंबा है।', ALREADY: 'इस मोबाइल नंबर से यह फ़ॉर्म पहले ही भरा जा चुका है।', EMPTY: 'कम से कम एक प्रश्न का उत्तर दें।', CLOSED: 'अब इस फ़ॉर्म में उत्तर नहीं लिए जा रहे हैं।',
      MANY: 'इस कनेक्शन से बहुत अधिक फ़ॉर्म भेजे गए हैं। कृपया कुछ समय बाद प्रयास करें।', CHANGED: 'यह फ़ॉर्म बदल गया है। कृपया पृष्ठ फिर से खोलें।', FAILED: 'आपके उत्तर नहीं भेजे जा सके। कृपया फिर से प्रयास करें।',
    } as Record<string, string>,
  },
};
const CARD = 'rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 p-4 sm:p-5';
const FIELD = 'w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-slate-800 px-3 py-2.5 text-base text-slate-900 dark:text-white';
const NOTE = 'text-sm text-slate-600 dark:text-slate-400';
const CHOICE = 'inline-flex items-center rounded-xl border border-slate-300 dark:border-white/15 text-slate-800 dark:text-slate-200 text-sm font-semibold cursor-pointer min-h-11 has-checked:bg-[#8B1A2B] has-checked:border-[#8B1A2B] has-checked:text-white! has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-[#F28C00]';
const HINDI = /[\u0900-\u097F]/;

function check(x: FormQuestion, v: FormAnswer | undefined): string {
  if (Array.isArray(v)) return v.some(o => o === OTHER) ? 'OTHER' : !v.length && x.required ? 'REQUIRED' : '';
  const s = (v || '').trim();
  if (!s) return x.required ? 'REQUIRED' : '';
  if (x.type === 'MOBILE') return /^(\+?91|0)?[6-9]\d{9}$/.test(s.replace(/[\s-]/g, '')) ? '' : 'MOBILE';
  if (x.type === 'EMAIL') return /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']{2,}$/.test(s) ? '' : 'EMAIL';
  if (x.type === 'NUMBER') return /^-?\d{1,12}(\.\d{1,4})?$/.test(s) ? '' : 'NUMBER';
  return '';
}

export default function FormView({ form, slug, open = true, preview = false }: { form: FormContent; slug: string; open?: boolean; preview?: boolean }) {
  const { locale } = useLocale();
  const user = useAuthStore(s => s.user), token = useAuthStore(s => s.accessToken);
  // The page speaks Hindi when the student reads in Hindi and the form has Hindi, or when it is written only in Hindi
  const lang = HINDI.test(form.title) || (form.title_hi && locale === 'hi') ? 'hi' : 'en', t = TEXT[lang];
  const say = (en: string, hi: string) => (lang === 'hi' ? hi || en : en || hi);
  const [typed, setTyped] = useState<FormAnswers>({});
  const [website, setWebsite] = useState('');
  const [error, setError] = useState<{ at: string; code: string } | null>(null);
  const [state, setState] = useState<'open' | 'sending' | 'sent'>('open');
  const done = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (state === 'sent' && !preview) { done.current?.focus(); window.scrollTo({ top: 0 }); } }, [state, preview]);

  const known = preview ? {} : { NAME: user?.fullName, MOBILE: user?.mobile, EMAIL: user?.email } as Record<string, string | undefined>;
  const answers: FormAnswers = { ...Object.fromEntries(form.questions.filter(x => known[x.type]).map(x => [x.id, known[x.type]!])), ...typed };
  const shown = visibleQuestions(form.questions, answers);
  const put = (x: FormQuestion, v: FormAnswer) => { setError(null); setTyped(a => ({ ...a, [x.id]: v })); };
  const fail = (at: string, code: string) => {
    setState('open'); setError({ at, code: t.errors[code] ? code : 'FAILED' });
    const box = document.getElementById(`q-${at}`);
    box?.scrollIntoView({ block: 'center' });
    (box?.querySelector('input,textarea,select') as HTMLElement | null)?.focus({ preventScroll: true });
  };
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    for (const x of shown) { const code = x.type === 'HEADING' ? '' : check(x, answers[x.id]); if (code) return fail(x.id, code); }
    if (preview) return setState('sent');
    setError(null); setState('sending');
    try {
      const res = await fetch(`${BACKEND_URL}/api/forms/${encodeURIComponent(slug)}/responses`, {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ lang, website, answers: Object.fromEntries(shown.filter(x => answers[x.id]?.length).map(x => [x.id, answers[x.id]])) }),
      });
      if (res.ok) { setTyped({}); setState('sent'); return; }
      const body = await res.json().catch(() => ({}));
      fail(body.question || '', body.code || 'FAILED');
    } catch { fail('', 'FAILED'); }
  };

  const field = (x: FormQuestion) => {
    const v = answers[x.id], list = Array.isArray(v) ? v : [], text = typeof v === 'string' ? v : '', name = say(x.label, x.label_hi), bad = error?.at === x.id;
    const common = { id: `f-${x.id}`, 'aria-invalid': bad || undefined, 'aria-describedby': bad ? `e-${x.id}` : undefined, className: FIELD, value: text, onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => put(x, e.target.value) };
    const otherText = list.find(o => o.startsWith(OTHER));
    switch (x.type) {
      case 'LONG': return <textarea {...common} rows={4} maxLength={3000} />;
      case 'DROPDOWN': return (
        <select id={common.id} aria-invalid={common['aria-invalid']} aria-describedby={common['aria-describedby']} className={FIELD} value={list[0] || ''} onChange={e => put(x, e.target.value ? [e.target.value] : [])}>
          <option value="">{t.choose}</option>{x.options.map(o => <option key={o.id} value={o.id}>{say(o.text, o.text_hi)}</option>)}
        </select>
      );
      case 'CHOICE': case 'MULTI': {
        const many = x.type === 'MULTI', on = (o: string) => (o === OTHER ? otherText !== undefined : list.includes(o));
        const pick = (o: string) => put(x, many ? (on(o) ? list.filter(p => (o === OTHER ? !p.startsWith(OTHER) : p !== o)) : [...list, o]) : [o]);
        return (
          <div className="space-y-2">
            {[...x.options.map(o => ({ id: o.id, text: say(o.text, o.text_hi) })), ...(x.other ? [{ id: OTHER, text: t.other }] : [])].map(o => (
              <label key={o.id} className={`${CHOICE} w-full px-3 py-2`}><input type={many ? 'checkbox' : 'radio'} name={x.id} checked={on(o.id)} onChange={() => pick(o.id)} className="sr-only" />{o.text}</label>
            ))}
            {otherText !== undefined && <input aria-label={`${name}: ${t.other}`} placeholder={t.otherHint} maxLength={200} value={otherText.slice(OTHER.length)} onChange={e => put(x, [...list.filter(o => !o.startsWith(OTHER)), OTHER + e.target.value])} className={FIELD} />}
          </div>
        );
      }
      case 'RATING': return (
        <div className="w-fit">
          <div className="flex gap-1.5">{[1, 2, 3, 4, 5].map(n => <label key={n} className={`${CHOICE} w-11 justify-center`}><input type="radio" name={x.id} checked={text === String(n)} onChange={() => put(x, String(n))} aria-label={t.scale(n)} className="sr-only" /><span aria-hidden="true">{n}</span></label>)}</div>
          <div className={`${NOTE} flex justify-between mt-1.5`}><span>{t.low}</span><span>{t.high}</span></div>
        </div>
      );
      case 'MOBILE': return <input {...common} type="tel" autoComplete="tel" maxLength={16} />;
      case 'EMAIL': return <input {...common} type="email" autoComplete="email" maxLength={190} />;
      case 'NAME': return <input {...common} autoComplete="name" maxLength={60} />;
      case 'DATE': return <input {...common} type="date" />;
      case 'NUMBER': return <input {...common} inputMode="decimal" maxLength={18} />;
      default: return <input {...common} maxLength={300} />;
    }
  };
  const Title = preview ? 'h2' : 'h1';

  if (!open || state === 'sent') return (
    <div lang={lang} className={`${CARD} text-center py-12`}>
      {open && <CheckCircle2 className="w-12 h-12 mx-auto text-emerald-600 mb-3" />}
      <Title ref={done} tabIndex={-1} className="text-2xl font-heading font-black text-slate-900 dark:text-white outline-none">{open ? t.thanks : t.closed}</Title>
      <p className={`${NOTE} mt-2 whitespace-pre-line`}>{open ? say(form.thanks, form.thanks_hi) || t.saved : t.closedNote}</p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        {open && <button type="button" onClick={() => setState('open')} className="min-h-11 px-4 rounded-xl border border-slate-300 dark:border-white/15 text-sm font-bold text-slate-800 dark:text-slate-200 cursor-pointer">{t.another}</button>}
        {!preview && <Link href="/" className="min-h-11 px-4 inline-flex items-center rounded-xl border border-slate-300 dark:border-white/15 text-sm font-bold text-slate-800 dark:text-slate-200">{t.home}</Link>}
      </div>
    </div>
  );

  return (
    <form lang={lang} onSubmit={send} noValidate className="space-y-4">
      <div className="pb-1">
        <Title className="text-2xl sm:text-3xl font-heading font-black text-slate-900 dark:text-white leading-tight break-words">{say(form.title, form.title_hi)}</Title>
        {(form.intro || form.intro_hi) && <p className={`${NOTE} mt-2 whitespace-pre-line`}>{say(form.intro, form.intro_hi)}</p>}
      </div>
      {shown.map(x => {
        const label = say(x.label, x.label_hi), help = say(x.help, x.help_hi) || (x.type === 'MULTI' ? t.many : '');
        if (x.type === 'HEADING') return <div key={x.id} className="pt-4"><h2 className="text-lg font-heading font-black text-slate-900 dark:text-white">{label}</h2>{help && <p className={`${NOTE} mt-1`}>{help}</p>}</div>;
        const group = x.type === 'CHOICE' || x.type === 'MULTI' || x.type === 'RATING', Box = group ? 'fieldset' : 'div';
        const words = <>{label}{x.required && <span className="ml-2 text-xs font-semibold text-red-700 dark:text-red-400">{t.must}</span>}</>;
        return (
          <Box key={x.id} id={`q-${x.id}`} className={CARD}>
            {group && <legend className="sr-only">{label}</legend>}
            <div className="mb-3">
              {group ? <p aria-hidden="true" className="text-base font-bold text-slate-900 dark:text-white break-words">{words}</p> : <label htmlFor={`f-${x.id}`} className="block text-base font-bold text-slate-900 dark:text-white break-words">{words}</label>}
              {help && <p className={`${NOTE} mt-0.5`}>{help}</p>}
            </div>
            {field(x)}
            {group && x.type !== 'MULTI' && !x.required && !!answers[x.id]?.length && <button type="button" onClick={() => put(x, x.type === 'RATING' ? '' : [])} aria-label={`${t.clear}: ${label}`} className="mt-1 min-h-9 text-xs font-semibold underline text-slate-600 dark:text-slate-400 cursor-pointer">{t.clear}</button>}
            {error?.at === x.id && <p id={`e-${x.id}`} role="alert" className="text-sm font-semibold text-red-700 dark:text-red-400 mt-2">{t.errors[error.code]}</p>}
          </Box>
        );
      })}
      <input value={website} onChange={e => setWebsite(e.target.value)} name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
      {error && !shown.some(x => x.id === error.at) && <p role="alert" className="text-sm font-semibold text-red-700 dark:text-red-400">{t.errors[error.code]}</p>}
      <button type="submit" disabled={state === 'sending'} className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-12 px-8 rounded-xl bg-[#8B1A2B] hover:bg-[#741523] text-white font-bold disabled:opacity-60 cursor-pointer">
        {state === 'sending' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} {state === 'sending' ? t.sending : t.send}
      </button>
      <p className="text-xs text-slate-600 dark:text-slate-400">{form.makeLeads && `${t.contact} `}<Link href="/privacy-policy" target="_blank" className="underline">{t.privacy}</Link></p>
    </form>
  );
}

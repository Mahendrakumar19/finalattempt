'use client';

// Feedback on the current affairs articles and magazines, in English and Hindi. No login is needed; only what was
// read and the overall rating must be answered.
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, Loader2, Send } from 'lucide-react';
import { useLocale } from '@/context/LocaleContext';
import { useAuthStore } from '@/stores/authStore';

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000';
const TEXT = {
  en: {
    back: 'Back to Current Affairs', title: 'Current Affairs Feedback', intro: 'Your answers help us make the magazine better. It takes about two minutes, and you do not need to log in.',
    must: 'Required', source: 'What do you read?', sources: { DAILY: 'Daily articles', WEEKLY: 'Weekly magazine', MONTHLY: 'Monthly magazine', YEARLY: 'Yearly magazine' },
    overall: 'How good is it overall?', low: 'Poor', high: 'Excellent', scale: (n: number) => `${n} out of 5`,
    parts: 'How good is each part?', partsNote: '1 is poor and 5 is excellent. Leave a part empty if you have not used it.', clear: 'Clear',
    ratings: {
      chapters: ['Chapter names and order', 'Such as Polity and Governance Orbit, Economy Orbit'], headings: ['Headings and subheadings', 'Is the article easy to read and revise?'],
      pib50: ['PIB-50 Orbit', 'Important PIB news in short, at the front of the magazine'], aids: ['Map of the Month, key lines and Know the Term', ''],
      language: ['Language', 'Is it simple and clear?'], quizzes: ['Topic quizzes', 'Opened with the QR code or on the website'],
    },
    diagrams: 'Diagrams and flowcharts are', diagramWords: { LESS: 'Too few', RIGHT: 'Just right', MORE: 'Too many' }, length: 'The articles are', lengthWords: { LESS: 'Too short', RIGHT: 'Just right', MORE: 'Too long' },
    improve: 'Which chapters should be better?', improveNote: 'Choose as many as you like.',
    chapters: { POLITY: 'Polity and Governance', IR: 'International Relations', ECONOMY: 'Economy', SECURITY: 'Security and Defence', ENVIRONMENT: 'Environment and Geography', SOCIAL: 'Social Issues', SCIENCE: 'Science and Technology', CULTURE: 'History, Art and Culture', ETHICS: 'Ethics', SCHEMES: 'Schemes in News', STATE: 'State Special', PLACES: 'Places in News', PERSONALITIES: 'Personalities in News' },
    comment: 'What should we add, change or remove?', commentHint: 'Write in English or Hindi',
    you: 'About you (optional)', youNote: 'Give your number only if you are happy to be contacted about your suggestion.', name: 'Name', mobile: 'Mobile number', badMobile: 'Enter a valid 10-digit mobile number, or leave it empty.',
    send: 'Send feedback', sending: 'Sending…', needSource: 'Choose what you read.', needOverall: 'Give an overall rating.', failed: 'Your feedback could not be sent. Please try again.', many: 'Too many forms were sent from this connection. Please try again after some time.',
    thanks: 'Thank you for your feedback', thanksNote: 'Our team will read it before preparing the next magazine.', another: 'Send another response',
  },
  hi: {
    back: 'करेंट अफेयर्स पर वापस', title: 'करेंट अफेयर्स पर प्रतिक्रिया', intro: 'आपके उत्तर पत्रिका को बेहतर बनाने में हमारी मदद करते हैं। इसमें लगभग दो मिनट लगते हैं और लॉगिन की आवश्यकता नहीं है।',
    must: 'आवश्यक', source: 'आप क्या पढ़ते हैं?', sources: { DAILY: 'दैनिक लेख', WEEKLY: 'साप्ताहिक पत्रिका', MONTHLY: 'मासिक पत्रिका', YEARLY: 'वार्षिक पत्रिका' },
    overall: 'कुल मिलाकर यह कैसी है?', low: 'खराब', high: 'उत्कृष्ट', scale: (n: number) => `5 में से ${n}`,
    parts: 'प्रत्येक भाग कैसा है?', partsNote: '1 का अर्थ खराब और 5 का अर्थ उत्कृष्ट है। जिस भाग का उपयोग नहीं किया, उसे खाली छोड़ दें।', clear: 'हटाएँ',
    ratings: {
      chapters: ['अध्यायों के नाम और क्रम', 'जैसे राजव्यवस्था और शासन ऑर्बिट, अर्थव्यवस्था ऑर्बिट'], headings: ['शीर्षक और उपशीर्षक', 'क्या लेख पढ़ना और दोहराना आसान है?'],
      pib50: ['PIB-50 ऑर्बिट', 'पत्रिका की शुरुआत में PIB के महत्वपूर्ण समाचार संक्षेप में'], aids: ['माह का मानचित्र, मुख्य पंक्ति और शब्दावली', ''],
      language: ['भाषा', 'क्या यह सरल और स्पष्ट है?'], quizzes: ['विषय के अनुसार क्विज़', 'QR कोड से या वेबसाइट पर'],
    },
    diagrams: 'चित्र और फ़्लोचार्ट', diagramWords: { LESS: 'कम हैं', RIGHT: 'पर्याप्त हैं', MORE: 'अधिक हैं' }, length: 'लेखों की लंबाई', lengthWords: { LESS: 'कम है', RIGHT: 'सही है', MORE: 'अधिक है' },
    improve: 'कौन-से अध्याय बेहतर होने चाहिए?', improveNote: 'आप एक से अधिक चुन सकते हैं।',
    chapters: { POLITY: 'राजव्यवस्था और शासन', IR: 'अंतरराष्ट्रीय संबंध', ECONOMY: 'अर्थव्यवस्था', SECURITY: 'सुरक्षा और रक्षा', ENVIRONMENT: 'पर्यावरण और भूगोल', SOCIAL: 'सामाजिक मुद्दे', SCIENCE: 'विज्ञान एवं प्रौद्योगिकी', CULTURE: 'इतिहास, कला एवं संस्कृति', ETHICS: 'नीतिशास्त्र', SCHEMES: 'चर्चित योजनाएँ', STATE: 'राज्य विशेष', PLACES: 'चर्चित स्थल', PERSONALITIES: 'चर्चित व्यक्तित्व' },
    comment: 'हमें क्या जोड़ना, बदलना या हटाना चाहिए?', commentHint: 'हिंदी या अंग्रेज़ी में लिखें',
    you: 'आपके बारे में (वैकल्पिक)', youNote: 'अपना नंबर तभी दें जब आप अपने सुझाव पर संपर्क के लिए सहमत हों।', name: 'नाम', mobile: 'मोबाइल नंबर', badMobile: '10 अंकों का सही मोबाइल नंबर लिखें या इसे खाली छोड़ दें।',
    send: 'प्रतिक्रिया भेजें', sending: 'भेजी जा रही है…', needSource: 'चुनें कि आप क्या पढ़ते हैं।', needOverall: 'कुल रेटिंग दें।', failed: 'आपकी प्रतिक्रिया नहीं भेजी जा सकी। कृपया फिर से प्रयास करें।', many: 'इस कनेक्शन से बहुत अधिक फ़ॉर्म भेजे गए हैं। कृपया कुछ समय बाद प्रयास करें।',
    thanks: 'आपकी प्रतिक्रिया के लिए धन्यवाद', thanksNote: 'अगली पत्रिका तैयार करने से पहले हमारी टीम इसे पढ़ेगी।', another: 'एक और प्रतिक्रिया भेजें',
  },
};
type Rating = keyof typeof TEXT.en.ratings;
type Source = keyof typeof TEXT.en.sources;
type Amount = keyof typeof TEXT.en.diagramWords;
type Chapter = keyof typeof TEXT.en.chapters;
const keys = <T extends object>(o: T) => Object.keys(o) as (keyof T)[];
const EMPTY = { source: '' as Source | '', overall: 0, ratings: {} as Partial<Record<Rating, number>>, diagrams: '' as Amount | '', length: '' as Amount | '', improve: [] as Chapter[], comment: '', mobile: '', website: '' };

const CARD = 'rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 p-4 sm:p-5';
const FIELD = 'w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-slate-800 px-3 py-2.5 text-base text-slate-900 dark:text-white';
const QUESTION = 'text-base font-bold text-slate-900 dark:text-white';
const NOTE = 'text-sm text-slate-600 dark:text-slate-400';
const CHOICE = 'inline-flex items-center justify-center rounded-xl border border-slate-300 dark:border-white/15 text-slate-800 dark:text-slate-200 font-semibold cursor-pointer min-h-11 has-checked:bg-[#8B1A2B] has-checked:border-[#8B1A2B] has-checked:text-white! has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-[#F28C00]';

function Scale({ name, value, label, onChange }: { name: string; value: number; label: (n: number) => string; onChange: (n: number) => void }) {
  return (
    <div className="flex gap-1.5">
      {[1, 2, 3, 4, 5].map(n => (
        <label key={n} className={`${CHOICE} w-11`}>
          <input type="radio" name={name} checked={value === n} onChange={() => onChange(n)} aria-label={label(n)} className="sr-only" />
          <span aria-hidden="true">{n}</span>
        </label>
      ))}
    </div>
  );
}

export default function FeedbackForm() {
  const { locale } = useLocale();
  const lang = locale === 'hi' ? 'hi' : 'en', t = TEXT[lang];
  const user = useAuthStore(s => s.user), token = useAuthStore(s => s.accessToken);
  const [form, setForm] = useState(EMPTY);
  const [typedName, setName] = useState<string | null>(null);
  const [error, setError] = useState<{ at: 'source' | 'overall' | 'mobile' | 'send'; text: string } | null>(null);
  const [state, setState] = useState<'open' | 'sending' | 'sent'>('open');
  const top = useRef<HTMLHeadingElement>(null);
  const name = typedName ?? user?.fullName ?? '';
  const set = (d: Partial<typeof EMPTY>) => { setError(null); setForm(f => ({ ...f, ...d })); };
  const rate = (k: Rating, n: number) => set({ ratings: { ...form.ratings, [k]: n || undefined } });

  useEffect(() => { if (state === 'sent') { top.current?.focus(); window.scrollTo({ top: 0 }); } }, [state]);

  const stop = (at: 'source' | 'overall' | 'mobile', text: string) => {
    setError({ at, text });
    const box = document.getElementById(`fb-${at}`);
    box?.scrollIntoView({ block: 'center' });
    (box?.querySelector('input') as HTMLInputElement | null)?.focus({ preventScroll: true });
  };
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.source) return stop('source', t.needSource);
    if (!form.overall) return stop('overall', t.needOverall);
    if (form.mobile.trim() && !/^(\+?91|0)?[6-9]\d{9}$/.test(form.mobile.replace(/[\s-]/g, ''))) return stop('mobile', t.badMobile);
    setError(null); setState('sending');
    try {
      const res = await fetch(`${BACKEND_URL}/api/current-affairs-feedback`, {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ ...form, name, lang }),
      });
      if (!res.ok) { setState('open'); setError({ at: 'send', text: res.status === 429 ? t.many : t.failed }); return; }
      setForm(EMPTY); setState('sent');
    } catch { setState('open'); setError({ at: 'send', text: t.failed }); }
  };
  const problem = (at: string) => (error?.at === at ? <p role="alert" className="text-sm font-semibold text-red-700 dark:text-red-400 mt-2">{error.text}</p> : null);
  const required = <span className="ml-2 text-xs font-semibold text-red-700 dark:text-red-400">{t.must}</span>;
  const amount = (key: 'diagrams' | 'length', title: string, words: Record<Amount, string>) => (
    <fieldset className={CARD}>
      <legend className="sr-only">{title}</legend>
      <p aria-hidden="true" className={`${QUESTION} mb-3`}>{title}</p>
      <div className="grid grid-cols-3 gap-2">
        {keys(words).map(k => (
          <label key={k} className={`${CHOICE} px-2 text-sm text-center`}><input type="radio" name={key} checked={form[key] === k} onChange={() => set({ [key]: k })} className="sr-only" />{words[k]}</label>
        ))}
      </div>
    </fieldset>
  );

  return (
    <div lang={lang} className="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-5">
      <Link href="/current-affairs" className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-600 dark:text-slate-300 hover:underline"><ArrowLeft className="w-4 h-4" /> {t.back}</Link>
      {state === 'sent' ? (
        <div className={`${CARD} text-center py-12`}>
          <CheckCircle2 className="w-12 h-12 mx-auto text-emerald-600" />
          <h1 ref={top} tabIndex={-1} className="text-2xl font-heading font-black text-slate-900 dark:text-white mt-3 outline-none">{t.thanks}</h1>
          <p className={`${NOTE} mt-2`}>{t.thanksNote}</p>
          <button type="button" onClick={() => setState('open')} className="mt-6 min-h-11 px-4 rounded-xl border border-slate-300 dark:border-white/15 text-sm font-bold text-slate-800 dark:text-slate-200 cursor-pointer">{t.another}</button>
        </div>
      ) : (
        <form onSubmit={send} noValidate className="space-y-5">
          <div>
            <h1 className="text-2xl sm:text-3xl font-heading font-black text-slate-900 dark:text-white leading-tight">{t.title}</h1>
            <p className={`${NOTE} mt-2`}>{t.intro}</p>
          </div>

          <fieldset id="fb-source" className={CARD}>
            <legend className="sr-only">{t.source}</legend>
            <p aria-hidden="true" className={`${QUESTION} mb-3`}>{t.source}{required}</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {keys(t.sources).map(k => (
                <label key={k} className={`${CHOICE} px-2 text-sm text-center`}><input type="radio" name="source" checked={form.source === k} onChange={() => set({ source: k })} className="sr-only" />{t.sources[k]}</label>
              ))}
            </div>
            {problem('source')}
          </fieldset>

          <fieldset id="fb-overall" className={CARD}>
            <legend className="sr-only">{t.overall}</legend>
            <p aria-hidden="true" className={`${QUESTION} mb-3`}>{t.overall}{required}</p>
            <div className="w-fit">
              <Scale name="overall" value={form.overall} label={t.scale} onChange={n => set({ overall: n })} />
              <div className={`${NOTE} flex justify-between mt-1.5`}><span>{t.low}</span><span>{t.high}</span></div>
            </div>
            {problem('overall')}
          </fieldset>

          <section className={CARD}>
            <h2 className={QUESTION}>{t.parts}</h2>
            <p className={`${NOTE} mt-1`}>{t.partsNote}</p>
            <div className="divide-y divide-slate-200 dark:divide-white/10 mt-2">
              {keys(t.ratings).map(k => (
                <fieldset key={k} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <legend className="sr-only">{t.ratings[k][0]}</legend>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">{t.ratings[k][0]}</p>
                    {t.ratings[k][1] && <p className={NOTE}>{t.ratings[k][1]}</p>}
                  </div>
                  <div className="flex items-center gap-2 shrink-0 sm:flex-row-reverse">
                    <Scale name={k} value={form.ratings[k] || 0} label={t.scale} onChange={n => rate(k, n)} />
                    {!!form.ratings[k] && <button type="button" onClick={() => rate(k, 0)} aria-label={`${t.clear}: ${t.ratings[k][0]}`} className="min-h-11 px-1 text-xs font-semibold underline text-slate-600 dark:text-slate-400 cursor-pointer">{t.clear}</button>}
                  </div>
                </fieldset>
              ))}
            </div>
          </section>

          <div className="grid md:grid-cols-2 gap-5">
            {amount('diagrams', t.diagrams, t.diagramWords)}
            {amount('length', t.length, t.lengthWords)}
          </div>

          <fieldset className={CARD}>
            <legend className="sr-only">{t.improve}</legend>
            <p aria-hidden="true" className={QUESTION}>{t.improve}</p>
            <p className={`${NOTE} mt-1 mb-3`}>{t.improveNote}</p>
            <div className="flex flex-wrap gap-2">
              {keys(t.chapters).map(k => (
                <label key={k} className={`${CHOICE} px-3 text-sm`}><input type="checkbox" checked={form.improve.includes(k)} onChange={() => set({ improve: form.improve.includes(k) ? form.improve.filter(x => x !== k) : [...form.improve, k] })} className="sr-only" />{t.chapters[k]}</label>
              ))}
            </div>
          </fieldset>

          <div className={CARD}>
            <label htmlFor="fb-comment" className={`${QUESTION} block mb-3`}>{t.comment}</label>
            <textarea id="fb-comment" rows={5} maxLength={1500} value={form.comment} placeholder={t.commentHint} onChange={e => set({ comment: e.target.value })} className={FIELD} />
          </div>

          <section className={CARD}>
            <h2 className={QUESTION}>{t.you}</h2>
            <p className={`${NOTE} mt-1 mb-3`}>{t.youNote}</p>
            <div className="grid sm:grid-cols-2 gap-3">
              <label className="text-sm font-semibold text-slate-800 dark:text-slate-200 space-y-1"><span>{t.name}</span><input value={name} maxLength={60} autoComplete="name" onChange={e => setName(e.target.value)} className={FIELD} /></label>
              <div id="fb-mobile"><label className="block text-sm font-semibold text-slate-800 dark:text-slate-200 space-y-1"><span>{t.mobile}</span><input value={form.mobile} maxLength={16} type="tel" autoComplete="tel" onChange={e => set({ mobile: e.target.value })} className={FIELD} /></label>{problem('mobile')}</div>
            </div>
          </section>
          <input value={form.website} onChange={e => set({ website: e.target.value })} name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />

          {problem('send')}
          <button type="submit" disabled={state === 'sending'} className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-12 px-6 rounded-xl bg-[#8B1A2B] hover:bg-[#741523] text-white font-bold disabled:opacity-60 cursor-pointer">
            {state === 'sending' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} {state === 'sending' ? t.sending : t.send}
          </button>
        </form>
      )}
    </div>
  );
}

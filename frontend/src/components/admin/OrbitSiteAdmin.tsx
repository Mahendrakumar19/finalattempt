'use client';

// Orbit360 (orbit360.in) site settings: banners, the pinned story, the sidebar promo, social links and videos.
// Stories, quizzes and PDFs come from Current Affairs, Daily Quiz and Compilation Review; this tab is everything else.
import { useEffect, useState } from 'react';
import { Globe2, Loader2, Plus, Save, Trash2, Upload, ExternalLink } from 'lucide-react';
import { adminHeaders, warnIfRefused } from '@/utils/adminAuth';
import { notify } from '@/utils/notify';

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000';
const API = `${BACKEND_URL}/api/orbit/v1`;

type Page = 'all' | 'home' | 'daily' | 'news' | 'quiz' | 'videos' | 'archive' | 'places';
type Banner = { id: string; on: boolean; pages: Page[]; tone: 'info' | 'sun' | 'alert'; text: string; textHi: string; link: string; linkLabel: string; linkLabelHi: string; until: string };
type Video = { id: string; title: string; titleHi: string; url: string; date: string; lang: 'both' | 'en' | 'hi' };
type Site = {
  banners: Banner[]; featuredSlug: string;
  promo: { on: boolean; imageUrl: string; link: string; alt: string; altHi: string };
  socials: Record<'instagram' | 'youtube' | 'telegram' | 'whatsapp' | 'x' | 'facebook', string>;
  videos: Video[]; updatedAt: string | null;
};

const PAGE_NAME: Record<Page, string> = {
  all: 'Every page', home: 'Home', daily: 'Daily editions', news: 'Story pages', quiz: 'Quiz', videos: 'Videos', archive: 'Archive and compilations', places: 'Places in news',
};
const TONE = { sun: 'Saffron (news)', info: 'Blue (information)', alert: 'Red (urgent)' };
const SOCIAL_NAME = { instagram: 'Instagram', youtube: 'YouTube', telegram: 'Telegram', whatsapp: 'WhatsApp channel', x: 'X (Twitter)', facebook: 'Facebook' };
const newId = () => Math.random().toString(36).slice(2, 10);
const today = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

const INPUT = 'w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white';
const LABEL = 'block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1';
const CARD = 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4';
const BTN = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold disabled:opacity-50';

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return <label className="block"><span className={LABEL}>{label}</span>{children}{hint && <span className="block text-[11px] text-slate-500 mt-1">{hint}</span>}</label>;
}

export default function OrbitSiteAdmin() {
  const [site, setSite] = useState<Site | null>(null);
  const [stories, setStories] = useState<{ slug: string; title: string }[]>([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState('');
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(`${API}/admin/site`, { headers: adminHeaders() });
        warnIfRefused(res.status);
        const body = await res.json();
        if (!body.success) throw new Error(body.error || 'Could not load the settings.');
        setSite(body.data);
      } catch (e: any) { setError(e.message || 'Server could not be reached.'); }
      try {
        const home = await fetch(`${API}/home?lang=en`).then(r => r.json());
        setStories((home?.data?.today?.articles || []).map((a: any) => ({ slug: a.slug, title: a.title })));
      } catch { /* the pinned-story list stays empty; the slug can still be typed */ }
    })();
  }, []);

  if (error && !site) return <div className="p-5 rounded-2xl bg-red-50 text-red-700 text-sm">{error}</div>;
  if (!site) return <div className="p-5 text-sm text-slate-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Loading Orbit360 settings…</div>;

  const set = (patch: Partial<Site>) => { setSite({ ...site, ...patch }); setSaved(''); };
  const setBanner = (i: number, patch: Partial<Banner>) => set({ banners: site.banners.map((b, j) => (j === i ? { ...b, ...patch } : b)) });
  const setVideo = (i: number, patch: Partial<Video>) => set({ videos: site.videos.map((v, j) => (j === i ? { ...v, ...patch } : v)) });

  const save = async () => {
    setSaving(true); setError('');
    try {
      const res = await fetch(`${API}/admin/site`, { method: 'PUT', headers: { ...adminHeaders(), 'content-type': 'application/json' }, body: JSON.stringify(site) });
      warnIfRefused(res.status);
      const body = await res.json();
      if (!body.success) throw new Error(body.error || 'Could not save.');
      setSite(body.data);
      setSaved('Saved. orbit360.in shows the change within a minute.');
    } catch (e: any) { setError(e.message || 'Server could not be reached.'); }
    setSaving(false);
  };

  const upload = async (file: File) => {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch(`${BACKEND_URL}/api/upload`, { method: 'POST', headers: adminHeaders(), body: fd });
      const data = await res.json().catch(() => ({}));
      if (data.success && data.url) set({ promo: { ...site.promo, imageUrl: data.url } });
      else notify(`Upload failed: ${data.error || 'Server error'}`);
    } catch { notify('Upload failed: server could not be reached.'); }
    setUploading(false);
  };
  const imgSrc = site.promo.imageUrl.startsWith('/') ? `${BACKEND_URL}${site.promo.imageUrl}` : site.promo.imageUrl;

  return (
    <div className="space-y-4">
      <div className={CARD}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2"><Globe2 size={18} /> Orbit360 site</h2>
            <p className="text-sm text-slate-500 mt-1 max-w-2xl">
              What appears on orbit360.in besides the news itself. Stories come from <b>Current Affairs</b>, quizzes from <b>Daily Quiz</b>
              (a quiz whose category contains “Mega” shows as the monthly mega quiz), and PDFs from <b>Compilation Review</b>.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <a className={`${BTN} bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200`} href="https://orbit360.in" target="_blank" rel="noopener"><ExternalLink size={14} /> Open site</a>
            <button className={`${BTN} bg-[#F28C00] text-white`} onClick={save} disabled={saving}>{saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Save all</button>
          </div>
        </div>
        {saved && <p className="text-sm text-emerald-700 bg-emerald-50 rounded-lg px-3 py-2">{saved}</p>}
        {error && <p className="text-sm text-red-700 bg-red-50 rounded-lg px-3 py-2">{error}</p>}
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs text-slate-600 dark:text-slate-300">
          {[
            ['Banners', 'A strip at the top of the pages you pick: results, new videos, a mega quiz date.'],
            ['Pinned story', 'Today’s lead story on the home page. Leave empty to lead with the most important story.'],
            ['Sidebar promo', 'One picture with a link in the home page sidebar, for a course or a book.'],
            ['Videos and socials', 'Your daily explainer videos on /videos and the home page, and links in the footer.'],
          ].map(([h, p]) => <div key={h} className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3"><b className="block text-slate-800 dark:text-white">{h}</b>{p}</div>)}
        </div>
      </div>

      {/* Banners */}
      <div className={CARD}>
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-black text-slate-900 dark:text-white">Banners</h3>
          <button className={`${BTN} bg-slate-900 text-white dark:bg-white dark:text-slate-900`} disabled={site.banners.length >= 10}
            onClick={() => set({ banners: [...site.banners, { id: newId(), on: true, pages: ['home'], tone: 'sun', text: '', textHi: '', link: '', linkLabel: '', linkLabelHi: '', until: '' }] })}>
            <Plus size={14} /> Add banner
          </button>
        </div>
        {site.banners.length === 0 && <p className="text-sm text-slate-500">No banners. Add one to show a message on the site.</p>}
        {site.banners.map((b, i) => (
          <div key={b.id} className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-3 justify-between">
              <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={b.on} onChange={e => setBanner(i, { on: e.target.checked })} /> Showing</label>
              <button className={`${BTN} text-red-600 hover:bg-red-50`} onClick={() => set({ banners: site.banners.filter((_, j) => j !== i) })}><Trash2 size={14} /> Remove</button>
            </div>
            <div className="grid md:grid-cols-2 gap-3">
              <Field label="Text in English"><input className={INPUT} maxLength={280} value={b.text} onChange={e => setBanner(i, { text: e.target.value })} placeholder="The November mega quiz is live." /></Field>
              <Field label="Text in Hindi" hint="Proper Hindi, not Hinglish. Empty: Hindi pages show the English text."><input className={INPUT} maxLength={280} value={b.textHi} onChange={e => setBanner(i, { textHi: e.target.value })} placeholder="नवंबर का मेगा क्विज़ शुरू हो गया है।" /></Field>
              <Field label="Link (optional)" hint="A page of the site such as /quiz, or a full https:// address."><input className={INPUT} value={b.link} onChange={e => setBanner(i, { link: e.target.value })} placeholder="/quiz" /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Link text, English"><input className={INPUT} maxLength={40} value={b.linkLabel} onChange={e => setBanner(i, { linkLabel: e.target.value })} placeholder="Take it" /></Field>
                <Field label="Link text, Hindi"><input className={INPUT} maxLength={40} value={b.linkLabelHi} onChange={e => setBanner(i, { linkLabelHi: e.target.value })} placeholder="क्विज़ दें" /></Field>
              </div>
              <Field label="Colour">
                <select className={INPUT} value={b.tone} onChange={e => setBanner(i, { tone: e.target.value as Banner['tone'] })}>
                  {Object.entries(TONE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </Field>
              <Field label="Show until (optional)" hint="The banner hides itself after this day."><input type="date" className={INPUT} value={b.until} onChange={e => setBanner(i, { until: e.target.value })} /></Field>
            </div>
            <div>
              <span className={LABEL}>Show on</span>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(PAGE_NAME) as Page[]).map(p => (
                  <label key={p} className={`text-xs px-2.5 py-1.5 rounded-full border cursor-pointer ${b.pages.includes(p) ? 'bg-[#0C1E3B] text-white border-[#0C1E3B]' : 'border-slate-300 dark:border-slate-700'}`}>
                    <input type="checkbox" className="sr-only" checked={b.pages.includes(p)}
                      onChange={e => setBanner(i, { pages: e.target.checked ? [...b.pages, p] : b.pages.filter(x => x !== p) })} />
                    {PAGE_NAME[p]}
                  </label>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Pinned story + promo */}
      <div className="grid lg:grid-cols-2 gap-4">
        <div className={CARD}>
          <h3 className="font-black text-slate-900 dark:text-white">Pinned story on the home page</h3>
          <Field label="Lead story" hint="Only works while the story is in the latest edition. Readers who pick an exam where it does not apply see the usual order.">
            <select className={INPUT} value={stories.some(s => s.slug === site.featuredSlug) || !site.featuredSlug ? site.featuredSlug : '__custom'}
              onChange={e => e.target.value !== '__custom' && set({ featuredSlug: e.target.value })}>
              <option value="">Most important story (automatic)</option>
              {stories.map(s => <option key={s.slug} value={s.slug}>{s.title}</option>)}
              {site.featuredSlug && !stories.some(s => s.slug === site.featuredSlug) && <option value="__custom">{site.featuredSlug} (not in today’s edition)</option>}
            </select>
          </Field>
        </div>

        <div className={CARD}>
          <div className="flex items-center justify-between">
            <h3 className="font-black text-slate-900 dark:text-white">Sidebar promo</h3>
            <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={site.promo.on} onChange={e => set({ promo: { ...site.promo, on: e.target.checked } })} /> Showing</label>
          </div>
          <div className="flex gap-3 items-start">
            {site.promo.imageUrl
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={imgSrc} alt="" className="w-28 h-28 object-cover rounded-xl border border-slate-200" />
              : <div className="w-28 h-28 rounded-xl border border-dashed border-slate-300 grid place-items-center text-[11px] text-slate-400 text-center p-2">Square picture, 600 × 600</div>}
            <div className="flex-1 space-y-2">
              <label className={`${BTN} bg-slate-100 dark:bg-slate-800 cursor-pointer w-fit`}>
                {uploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} Upload picture
                <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={uploading} onChange={e => e.target.files?.[0] && upload(e.target.files[0])} />
              </label>
              <Field label="Link" hint="Where the picture goes, such as a course page on finalattemptias.com."><input className={INPUT} value={site.promo.link} onChange={e => set({ promo: { ...site.promo, link: e.target.value } })} placeholder="https://finalattemptias.com/courses" /></Field>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Picture description, English" hint="Read out to blind readers."><input className={INPUT} maxLength={160} value={site.promo.alt} onChange={e => set({ promo: { ...site.promo, alt: e.target.value } })} /></Field>
            <Field label="Picture description, Hindi"><input className={INPUT} maxLength={160} value={site.promo.altHi} onChange={e => set({ promo: { ...site.promo, altHi: e.target.value } })} /></Field>
          </div>
        </div>
      </div>

      {/* Videos */}
      <div className={CARD}>
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="font-black text-slate-900 dark:text-white">Videos</h3>
            <p className="text-xs text-slate-500">Daily explainers: a YouTube or Instagram link. The newest show first on /videos and on the home page.</p>
          </div>
          <button className={`${BTN} bg-slate-900 text-white dark:bg-white dark:text-slate-900`} disabled={site.videos.length >= 40}
            onClick={() => set({ videos: [{ id: newId(), title: '', titleHi: '', url: '', date: today(), lang: 'both' }, ...site.videos] })}>
            <Plus size={14} /> Add video
          </button>
        </div>
        {site.videos.length === 0 && <p className="text-sm text-slate-500">No videos yet. The videos page shows Final Attempt’s YouTube uploads until you add some.</p>}
        {site.videos.map((v, i) => (
          <div key={v.id} className="grid md:grid-cols-[1fr_1fr_1.2fr_140px_120px_auto] gap-2 items-end rounded-xl border border-slate-200 dark:border-slate-700 p-3">
            <Field label="Title, English"><input className={INPUT} maxLength={160} value={v.title} onChange={e => setVideo(i, { title: e.target.value })} /></Field>
            <Field label="Title, Hindi"><input className={INPUT} maxLength={160} value={v.titleHi} onChange={e => setVideo(i, { titleHi: e.target.value })} /></Field>
            <Field label="Link (https)"><input className={INPUT} value={v.url} onChange={e => setVideo(i, { url: e.target.value })} placeholder="https://youtu.be/… or https://www.instagram.com/reel/…" /></Field>
            <Field label="Date"><input type="date" className={INPUT} value={v.date} onChange={e => setVideo(i, { date: e.target.value })} /></Field>
            <Field label="Language">
              <select className={INPUT} value={v.lang} onChange={e => setVideo(i, { lang: e.target.value as Video['lang'] })}>
                <option value="both">Both pages</option><option value="en">English pages</option><option value="hi">Hindi pages</option>
              </select>
            </Field>
            <button className={`${BTN} text-red-600 hover:bg-red-50 mb-0.5`} onClick={() => set({ videos: site.videos.filter((_, j) => j !== i) })} aria-label="Remove video"><Trash2 size={14} /></button>
          </div>
        ))}
      </div>

      {/* Socials */}
      <div className={CARD}>
        <h3 className="font-black text-slate-900 dark:text-white">Social links in the footer</h3>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {(Object.keys(SOCIAL_NAME) as (keyof Site['socials'])[]).map(k => (
            <Field key={k} label={SOCIAL_NAME[k]}><input className={INPUT} value={site.socials[k]} onChange={e => set({ socials: { ...site.socials, [k]: e.target.value } })} placeholder="https://" /></Field>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-end gap-3">
        {site.updatedAt && <span className="text-xs text-slate-500">Last saved {new Date(site.updatedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</span>}
        <button className={`${BTN} bg-[#F28C00] text-white`} onClick={save} disabled={saving}>{saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Save all</button>
      </div>
    </div>
  );
}

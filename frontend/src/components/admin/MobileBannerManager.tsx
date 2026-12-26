'use client';

import { useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, Loader2, Smartphone, Trash2, Upload } from 'lucide-react';
import { notify } from '@/utils/notify';

/** Size the phone banners are drawn at, on the website and in the app (4:3). */
export const MOBILE_BANNER_SIZE = { width: 1200, height: 900 };

const toList = (value?: string) => (value ? value.split(',').map(s => s.trim()).filter(Boolean) : []);

interface Props {
  value?: string;
  onChange: (next: string) => void;
  backendUrl: string;
  getAuthHeaders: () => Record<string, string>;
}

/**
 * Phone banners: shown instead of the wide banners on phones (below 640px) and in the mobile app.
 * Left empty, phones keep showing the wide banners.
 */
export default function MobileBannerManager({ value, onChange, backendUrl, getAuthHeaders }: Props) {
  const [uploading, setUploading] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const list = toList(value);

  const save = (next: string[]) => onChange(next.join(', '));

  const upload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setUploading(true);
    const added: string[] = [];
    try {
      for (const file of Array.from(files)) {
        const fd = new FormData();
        fd.append('file', file);
        const res = await fetch(`${backendUrl}/api/upload`, { method: 'POST', headers: getAuthHeaders(), body: fd });
        const data = await res.json().catch(() => ({}));
        if (data.success && data.url) added.push(data.url);
        else notify(`Failed to upload ${file.name}: ${data.error || 'Server error'}`);
      }
      if (added.length) save([...list, ...added]);
    } catch (err) {
      console.error('Mobile banner upload error:', err);
      notify('Upload failed. Please check network/backend connection.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const addUrl = () => {
    const url = urlInput.trim();
    if (!url) return;
    if (!list.includes(url)) save([...list, url]);
    setUrlInput('');
  };

  const move = (from: number, to: number) => {
    if (to < 0 || to >= list.length) return;
    const next = [...list];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    save(next);
  };

  return (
    <div className="space-y-3 pt-4 mt-2 border-t border-slate-200/80 dark:border-white/10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h4 className="font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>Mobile Banners (Phone website &amp; App)</span>
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Shown instead of the wide banners on phones and in the mobile app. Recommended size: {MOBILE_BANNER_SIZE.width}×{MOBILE_BANNER_SIZE.height} px (4:3).
            Keep text large and inside the middle. Leave empty to show the wide banners on phones too.
          </p>
        </div>
        <span className="self-start sm:self-auto text-xs px-2.5 py-1 rounded-full bg-blue-500/10 text-blue-700 dark:text-blue-300 font-bold border border-blue-500/20 shrink-0">
          {list.length} Mobile Slides
        </span>
      </div>

      {list.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {list.map((url, idx) => (
            <div key={`${url}-${idx}`} className="relative aspect-[4/3] rounded-xl overflow-hidden bg-slate-950 border border-slate-200 dark:border-white/10 group shadow-sm">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt={`Mobile slide ${idx + 1}`} className="w-full h-full object-cover" />
              <span className="absolute top-1.5 left-1.5 text-[10px] font-black text-blue-200 bg-slate-950/85 px-2 py-0.5 rounded-md">
                #{idx + 1}
              </span>
              <div className="absolute top-1.5 right-1.5 flex items-center gap-0.5 bg-slate-950/80 p-0.5 rounded-lg opacity-90 sm:opacity-0 group-hover:opacity-100 transition-opacity">
                <button type="button" disabled={idx === 0} onClick={() => move(idx, idx - 1)} title="Move left"
                  className="p-1 hover:bg-white/20 text-white rounded-md disabled:opacity-30">
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button type="button" disabled={idx === list.length - 1} onClick={() => move(idx, idx + 1)} title="Move right"
                  className="p-1 hover:bg-white/20 text-white rounded-md disabled:opacity-30">
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                <a href={url} target="_blank" rel="noreferrer" title="Open full size" className="p-1 hover:bg-white/20 text-white rounded-md">
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <button type="button" onClick={() => save(list.filter((_, i) => i !== idx))} title="Remove"
                  className="p-1 bg-red-500/80 hover:bg-red-600 text-white rounded-md cursor-pointer">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-2">
        <label className={`relative flex items-center justify-center gap-2 px-4 py-3 border-2 border-dashed rounded-xl cursor-pointer text-xs font-bold transition-all sm:w-72 shrink-0 ${
          uploading ? 'border-blue-400 bg-blue-500/10 text-blue-700 dark:text-blue-300' : 'border-blue-300 dark:border-blue-500/30 hover:border-blue-500 bg-white dark:bg-slate-900 text-slate-800 dark:text-white'
        }`}>
          <input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={uploading} onChange={upload}
            className="absolute inset-0 opacity-0 cursor-pointer" />
          {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4 text-blue-600 dark:text-blue-400" />}
          <span>{uploading ? 'Uploading…' : 'Upload Mobile Banners'}</span>
        </label>
        <input
          type="url"
          placeholder="Or paste mobile banner image URL"
          value={urlInput}
          onChange={(e) => setUrlInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addUrl(); } }}
          className="flex-1 px-4 py-2.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-xl outline-none font-mono text-slate-900 dark:text-white focus:border-blue-500"
        />
        <button type="button" onClick={addUrl}
          className="px-4 py-2.5 bg-slate-900 dark:bg-white text-white dark:text-slate-900 rounded-xl text-xs font-bold hover:bg-blue-600 dark:hover:bg-blue-300 transition-colors cursor-pointer shrink-0">
          Add URL
        </button>
      </div>
      <p className="text-[11px] text-slate-400">Click &quot;Save Changes&quot; above after adding or removing mobile banners.</p>
    </div>
  );
}

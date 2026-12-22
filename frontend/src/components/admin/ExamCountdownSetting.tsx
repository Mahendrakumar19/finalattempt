'use client';

import { useState } from 'react';
import { CalendarClock, Save, Trash2 } from 'lucide-react';

interface Props {
  settings: { featureFlags?: Record<string, unknown> };
  setSettings: (updater: (prev: never) => never) => void;
  getAdminAuthHeaders: () => Record<string, string>;
  backendUrl: string;
}

type Countdown = { label: string; date: string };

/**
 * Admin: the exam countdown shown at the top of every student's dashboard.
 * Stored in settings.featureFlags.examCountdown; the dashboard hides it when empty or past.
 */
export default function ExamCountdownSetting({ settings, setSettings, getAdminAuthHeaders, backendUrl }: Props) {
  const current = (settings.featureFlags?.examCountdown || null) as Countdown | null;
  const [label, setLabel] = useState(current?.label || '');
  const [date, setDate] = useState(current?.date || '');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const save = async (value: Countdown | null) => {
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch(`${backendUrl}/api/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
        body: JSON.stringify({ featureFlags: { ...(settings.featureFlags || {}), examCountdown: value } }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) throw new Error(data.error || `HTTP ${res.status}`);
      setSettings(((prev: { featureFlags?: Record<string, unknown> }) => ({
        ...prev,
        featureFlags: { ...(prev.featureFlags || {}), examCountdown: value },
      })) as never);
      if (!value) {
        setLabel('');
        setDate('');
      }
      setMessage(value ? 'Saved. Students will see it on their dashboard.' : 'Countdown removed.');
    } catch (err) {
      setMessage(`Could not save: ${(err as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 p-5 rounded-3xl shadow-xs space-y-4">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center">
          <CalendarClock className="w-5 h-5 text-amber-600" />
        </div>
        <div>
          <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">Student Dashboard Exam Countdown</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Exam ka naam aur date daaliye. Har student ke dashboard par &quot;{label || 'BPSC Prelims'}: N days left&quot; dikhega. Date nikal jaane par apne aap chhup jaayega.
          </p>
        </div>
      </div>
      <div className="flex flex-col sm:flex-row gap-3">
        <input
          value={label}
          onChange={e => setLabel(e.target.value)}
          placeholder="Exam name, e.g. 71st BPSC Prelims"
          maxLength={60}
          className="flex-1 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
        />
        <input
          type="date"
          value={date}
          onChange={e => setDate(e.target.value)}
          className="px-3 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
        />
        <button
          type="button"
          disabled={saving || !label.trim() || !date}
          onClick={() => save({ label: label.trim(), date })}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 text-xs font-black cursor-pointer"
        >
          <Save className="w-3.5 h-3.5" /> Save
        </button>
        {current && (
          <button
            type="button"
            disabled={saving}
            onClick={() => save(null)}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-rose-300 dark:border-rose-500/30 text-rose-600 text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5" /> Remove
          </button>
        )}
      </div>
      {message && <p className="text-xs font-bold text-slate-600 dark:text-slate-300">{message}</p>}
    </div>
  );
}

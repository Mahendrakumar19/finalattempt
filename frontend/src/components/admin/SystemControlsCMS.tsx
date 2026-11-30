'use client';

import { useState } from 'react';
import {
  Sliders, Shield, BookOpen, FileText, Check, RotateCcw,
  Save, AlertCircle, Zap, Lock, Users
} from 'lucide-react';

interface SystemControlsCMSProps<T extends { featureFlags?: Record<string, unknown> }> {
  settings: T;
  setSettings: React.Dispatch<React.SetStateAction<T>>;
  getAdminAuthHeaders: () => Record<string, string>;
  backendUrl: string;
}

interface ToggleOption {
  key: string;
  title: string;
  desc: string;
  defaultVal: boolean;
  badge: string;
  badgeColor: string;
}

export default function SystemControlsCMS<T extends { featureFlags?: Record<string, unknown> }>({
  settings,
  setSettings,
  getAdminAuthHeaders,
  backendUrl
}: SystemControlsCMSProps<T>) {
  const [saving, setSaving] = useState(false);
  const [saveBanner, setSaveBanner] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const ff = (settings.featureFlags || {}) as Record<string, unknown>;

  const getBool = (key: string, defaultVal: boolean): boolean => {
    if (ff[key] === undefined || ff[key] === null) return defaultVal;
    return Boolean(ff[key]);
  };

  const getNum = (key: string, defaultVal: number): number => {
    const val = Number(ff[key]);
    return !isNaN(val) && ff[key] !== undefined && ff[key] !== null && ff[key] !== '' ? val : defaultVal;
  };

  const persistFlags = async (nextFlags: Record<string, unknown>, message?: string) => {
    const updatedSettings: T = {
      ...settings,
      featureFlags: nextFlags
    };
    setSettings(updatedSettings);
    setSaving(true);
    setErrorBanner(null);
    try {
      const res = await fetch(`${backendUrl}/api/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
        body: JSON.stringify(updatedSettings)
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success !== false) {
        setSaveBanner(message || 'System rules updated & synced live!');
        setTimeout(() => setSaveBanner(null), 3000);
      } else {
        setErrorBanner(data.error || 'Failed to save system settings.');
      }
    } catch (err) {
      console.error('Error saving system settings:', err);
      setErrorBanner('Network error while saving system settings.');
    } finally {
      setSaving(false);
    }
  };

  const toggleFlag = (key: string, defaultVal: boolean, label: string) => {
    const current = getBool(key, defaultVal);
    const nextVal = !current;
    const nextFlags = { ...ff, [key]: nextVal };
    persistFlags(nextFlags, `${label}: ${nextVal ? 'ENABLED' : 'DISABLED'}`);
  };

  const updateNumberFlag = (key: string, value: number) => {
    const nextFlags = { ...ff, [key]: value };
    setSettings(prev => ({
      ...prev,
      featureFlags: nextFlags
    }));
  };

  const handleResetDefaults = () => {
    if (!confirm('Reset all System Rules & Test Policies to recommended defaults?')) return;
    const defaultFlags: Record<string, unknown> = {
      ...ff,
      mainsFreeTestsCount: 0,
      mainsSingleSubmissionPerTest: true,
      mainsRequireEnrollment: true,
      mainsAllowOpenPractice: true,
      mainsMaxFileSizeMb: 50,
      prelimsFreeTestsCount: 1,
      prelimsRequireEnrollment: true,
      prelimsSingleAttemptOnly: true,
      cbtShowInstantResults: true,
      cbtAllowSolutionReview: true,
      cbtBilingualToggle: true,
      cbtWatermark: true,
      cbtCameraProctoring: false,
      cbtFullscreenEnforcement: false,
      cbtTabSwitchWarning: false,
      cbtCalculator: false,
      allowRegistration: true,
      allowStudentChat: true,
      allowBookOrders: true,
      disableContentCopy: true,
      securityRollWatermark: true,
      singleDeviceSession: false,
      maintenanceMode: false,
      currentAffairsFilters: true,
      livePageBuilder: true,
      youtubeAutoSync: true,
      pdfPreviewer: true
    };
    persistFlags(defaultFlags, 'All system rules reset to recommended defaults!');
  };

  const mainsToggles: ToggleOption[] = [
    {
      key: 'mainsSingleSubmissionPerTest',
      title: '1 Copy Per Test (Strict Single Submission)',
      desc: 'Ek student har Mains test me sirf 1 hi answer copy submit kar sakta hai. OFF karne par multiple uploads allow honge.',
      defaultVal: true,
      badge: 'Mains Rule',
      badgeColor: 'text-indigo-600 dark:text-indigo-400 bg-indigo-500/10 border-indigo-500/20'
    },
    {
      key: 'mainsRequireEnrollment',
      title: 'Enforce Paid Enrollment on Mains Tests',
      desc: 'Paid Mains tests ke liye student ka enrolled hona zaroori hai. OFF karne par sabhi tests open ho jayenge.',
      defaultVal: true,
      badge: 'Paywall',
      badgeColor: 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/20'
    },
    {
      key: 'mainsAllowOpenPractice',
      title: 'Allow Open / General Practice Uploads',
      desc: 'Students ko bina kisi paid series ke General Practice answer copy upload karne ki permission dein.',
      defaultVal: true,
      badge: 'Open Practice',
      badgeColor: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
    }
  ];

  const prelimsToggles: ToggleOption[] = [
    {
      key: 'prelimsRequireEnrollment',
      title: 'Enforce Paid Enrollment on Prelims CBT',
      desc: 'Paid Prelims tests ke liye package purchase / enrollment zaroori hoga. OFF karne par sabhi Prelims tests open ho jayenge.',
      defaultVal: true,
      badge: 'Paywall',
      badgeColor: 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/20'
    },
    {
      key: 'prelimsSingleAttemptOnly',
      title: 'Single Attempt Only (No Retakes)',
      desc: 'Rank integrity ke liye ek test submit hone ke baad dubara attempt block rahega. OFF karne par practice retakes allow honge.',
      defaultVal: true,
      badge: 'Exam Integrity',
      badgeColor: 'text-rose-600 dark:text-rose-400 bg-rose-500/10 border-rose-500/20'
    },
    {
      key: 'cbtShowInstantResults',
      title: 'Instant Score & Rank Card',
      desc: 'Test submit karte hi student ko score, accuracy % aur rank card dikhaye.',
      defaultVal: true,
      badge: 'Student UX',
      badgeColor: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
    },
    {
      key: 'cbtAllowSolutionReview',
      title: 'Instant Solutions & Explanations',
      desc: 'Submit karne ke baad "Review Answers" aur detailed explanation unlock karein.',
      defaultVal: true,
      badge: 'Student UX',
      badgeColor: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
    },
    {
      key: 'cbtBilingualToggle',
      title: 'Bilingual Language Switch (EN / HI)',
      desc: 'Exam ke beech me English aur Hindi language switch karne ka button dikhaye.',
      defaultVal: true,
      badge: 'Exam Feature',
      badgeColor: 'text-blue-600 dark:text-blue-400 bg-blue-500/10 border-blue-500/20'
    },
    {
      key: 'cbtWatermark',
      title: 'Anti-Screenshot Student Watermark',
      desc: 'CBT exam screen par student ka naam aur roll number watermark show kare.',
      defaultVal: true,
      badge: 'Security',
      badgeColor: 'text-purple-600 dark:text-purple-400 bg-purple-500/10 border-purple-500/20'
    },
    {
      key: 'cbtFullscreenEnforcement',
      title: 'Strict Fullscreen Lock',
      desc: 'Exam ke dauran fullscreen mode force kare aur exit karne par warning de.',
      defaultVal: false,
      badge: 'Anti-Cheat',
      badgeColor: 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/20'
    },
    {
      key: 'cbtTabSwitchWarning',
      title: 'Tab Switch & Window Blur Monitor',
      desc: 'Student ke tab switch karne par security warning record aur display kare.',
      defaultVal: false,
      badge: 'Anti-Cheat',
      badgeColor: 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/20'
    },
    {
      key: 'cbtCameraProctoring',
      title: 'AI Webcam Face Proctoring',
      desc: 'Exam ke dauran webcam face detection track kare.',
      defaultVal: false,
      badge: 'Proctoring',
      badgeColor: 'text-rose-600 dark:text-rose-400 bg-rose-500/10 border-rose-500/20'
    },
    {
      key: 'cbtCalculator',
      title: 'On-Screen Virtual Calculator',
      desc: 'CSAT / numerical tests ke liye on-screen calculator enable kare.',
      defaultVal: false,
      badge: 'Exam Feature',
      badgeColor: 'text-cyan-600 dark:text-cyan-400 bg-cyan-500/10 border-cyan-500/20'
    }
  ];

  const platformToggles: ToggleOption[] = [
    {
      key: 'allowRegistration',
      title: 'Public Student Self-Registration',
      desc: 'Naye students ko khud signup / register karne ki permission dein.',
      defaultVal: true,
      badge: 'Auth',
      badgeColor: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
    },
    {
      key: 'allowStudentChat',
      title: 'Student Doubt Chat & Mentor Support',
      desc: 'Student portal me live mentor chat aur doubt resolution enable kare.',
      defaultVal: true,
      badge: 'Support',
      badgeColor: 'text-blue-600 dark:text-blue-400 bg-blue-500/10 border-blue-500/20'
    },
    {
      key: 'allowBookOrders',
      title: 'Publications & Book Store Ordering',
      desc: 'FA Publications books aur notes ke online orders accept kare.',
      defaultVal: true,
      badge: 'Store',
      badgeColor: 'text-indigo-600 dark:text-indigo-400 bg-indigo-500/10 border-indigo-500/20'
    },
    {
      key: 'securityRollWatermark',
      title: 'Dynamic PDF Roll Watermark',
      desc: 'PDF reader aur study materials par student roll number watermark lagaye.',
      defaultVal: true,
      badge: 'Anti-Leak',
      badgeColor: 'text-purple-600 dark:text-purple-400 bg-purple-500/10 border-purple-500/20'
    },
    {
      key: 'disableContentCopy',
      title: 'Anti-Copy & Right-Click Protection',
      desc: 'Study materials aur notes par text copy aur right-click block kare.',
      defaultVal: true,
      badge: 'IP Protection',
      badgeColor: 'text-blue-600 dark:text-blue-400 bg-blue-500/10 border-blue-500/20'
    },
    {
      key: 'singleDeviceSession',
      title: 'Single Concurrent Device Login',
      desc: 'Ek student account ek waqt par sirf ek hi browser/device par login reh sakega.',
      defaultVal: false,
      badge: 'Account Sharing',
      badgeColor: 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/20'
    },
    {
      key: 'currentAffairsFilters',
      title: 'Dynamic Current Affairs Module',
      desc: 'Daily, Weekly, Monthly Current Affairs module aur filters enable kare.',
      defaultVal: true,
      badge: 'Content',
      badgeColor: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
    },
    {
      key: 'pdfPreviewer',
      title: 'In-App PDF Previewer Modal',
      desc: 'Syllabus aur study notes ko app ke andar hi preview karne de.',
      defaultVal: true,
      badge: 'Reader',
      badgeColor: 'text-blue-600 dark:text-blue-400 bg-blue-500/10 border-blue-500/20'
    },
    {
      key: 'livePageBuilder',
      title: 'Live Custom Page Builder',
      desc: 'Admin ko custom /page/[slug] pages create karne de.',
      defaultVal: true,
      badge: 'CMS',
      badgeColor: 'text-indigo-600 dark:text-indigo-400 bg-indigo-500/10 border-indigo-500/20'
    },
    {
      key: 'youtubeAutoSync',
      title: 'YouTube Auto-Sync Engine',
      desc: 'Official channel se automated video sync enable kare.',
      defaultVal: true,
      badge: 'Media',
      badgeColor: 'text-rose-600 dark:text-rose-400 bg-rose-500/10 border-rose-500/20'
    },
    {
      key: 'maintenanceMode',
      title: 'Platform Maintenance Mode',
      desc: 'Public users ko maintenance notice dikhaye (Admin access chalu rahega).',
      defaultVal: false,
      badge: 'Ops Mode',
      badgeColor: 'text-rose-600 dark:text-rose-400 bg-rose-500/10 border-rose-500/20'
    }
  ];

  const renderToggleCard = (opt: ToggleOption) => {
    const isEnabled = getBool(opt.key, opt.defaultVal);
    return (
      <div
        key={opt.key}
        className={`flex flex-col justify-between p-4 rounded-2xl border transition-all ${
          isEnabled
            ? 'bg-emerald-500/[0.04] dark:bg-emerald-500/[0.03] border-emerald-500/30 shadow-xs'
            : 'bg-slate-50 dark:bg-slate-800/40 border-slate-200/80 dark:border-white/10 opacity-85 hover:opacity-100'
        }`}
      >
        <div className="space-y-1.5 mb-3">
          <div className="flex items-center justify-between gap-2">
            <span className={`text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md border ${opt.badgeColor}`}>
              {opt.badge}
            </span>
            <span className={`text-[10px] font-black uppercase ${isEnabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}>
              {isEnabled ? '● Allowed' : '○ Blocked'}
            </span>
          </div>
          <h4 className="font-bold text-xs text-slate-900 dark:text-white pt-0.5">{opt.title}</h4>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">{opt.desc}</p>
        </div>

        <div className="flex items-center justify-between pt-2.5 border-t border-slate-200/70 dark:border-white/5">
          <span className="text-[10px] font-bold text-slate-500">Toggle Status</span>
          <button
            type="button"
            disabled={saving}
            onClick={() => toggleFlag(opt.key, opt.defaultVal, opt.title)}
            className={`w-12 h-6 flex items-center rounded-full p-1 cursor-pointer transition-colors shrink-0 ${
              isEnabled ? 'bg-emerald-500 justify-end' : 'bg-slate-300 dark:bg-slate-700 justify-start'
            }`}
          >
            <div className="w-4 h-4 rounded-full bg-white shadow-md" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-8">
      {/* Header Banner */}
      <div className="bg-gradient-to-br from-slate-900 via-blue-950 to-indigo-950 border border-blue-500/30 p-6 sm:p-8 rounded-3xl text-white shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-2">
          <span className="text-[10px] font-black uppercase tracking-widest text-amber-400 bg-amber-500/20 border border-amber-500/30 px-3 py-1 rounded-xl inline-flex items-center gap-1.5">
            <Sliders className="w-3.5 h-3.5" />
            All-In-One Dynamic CMS Control Center
          </span>
          <h2 className="text-2xl sm:text-3xl font-heading font-black">
            System Rules, Test Policies &amp; Feature Permissions
          </h2>
          <p className="text-xs text-slate-300 max-w-2xl leading-relaxed">
            Yahan se aap bina kisi code change ke poori website aur Test Series (Prelims + Mains) ke rules control kar sakte hain — kitne tests free rakhne hain, 1 copy rule, retakes, security, registration aur har feature ko ON/OFF karein.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            disabled={saving}
            onClick={handleResetDefaults}
            className="px-4 py-2.5 bg-white/10 hover:bg-white/20 text-white font-bold text-xs rounded-xl border border-white/15 flex items-center gap-2 cursor-pointer transition-all"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Defaults
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => persistFlags(ff, 'All system rules & numeric limits saved!')}
            className="px-5 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs rounded-xl shadow-lg flex items-center gap-2 cursor-pointer transition-all"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save All Rules'}
          </button>
        </div>
      </div>

      {/* Status Toast */}
      {saveBanner && (
        <div className="p-4 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-xs font-black flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{saveBanner}</span>
        </div>
      )}
      {errorBanner && (
        <div className="p-4 rounded-2xl bg-red-500/15 border border-red-500/40 text-red-600 dark:text-red-400 text-xs font-black flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorBanner}</span>
        </div>
      )}

      {/* SECTION 1: MAINS TEST SERIES & ANSWER COPY CONTROLS */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 p-6 sm:p-8 rounded-3xl shadow-sm space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 dark:border-white/10 pb-4">
          <div>
            <h3 className="font-heading font-extrabold text-slate-900 dark:text-white text-lg flex items-center gap-2">
              <FileText className="w-5 h-5 text-indigo-500" />
              <span>Mains Test Series &amp; Answer Copy Rules</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Control karein kitne Mains tests free rahenge, ek test me kitni copy submit hogi, aur PDF size limit kya hogi.
            </p>
          </div>
          <span className="px-3 py-1 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 rounded-full text-[10px] font-black uppercase tracking-wider shrink-0 w-fit">
            Live Mains Enforcement
          </span>
        </div>

        {/* Numeric Limits Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-2xl bg-indigo-500/5 border border-indigo-500/20">
          <div className="space-y-1.5">
            <label className="text-xs font-black text-slate-800 dark:text-white block">
              🎁 Free Mains Tests Per Series (First N Tests Free)
            </label>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              0 = Sirf wahi tests free rahenge jinhe aapne &quot;🎁 Free Test&quot; mark kiya hai. 2 daalne par har series ke pehle 2 tests auto-free ho jayenge.
            </p>
            <div className="flex items-center gap-2 pt-1">
              <input
                type="number"
                min={0}
                max={50}
                value={getNum('mainsFreeTestsCount', 0)}
                onChange={e => updateNumberFlag('mainsFreeTestsCount', Math.max(0, Number(e.target.value)))}
                className="w-28 px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-white/15 rounded-xl text-sm font-black text-slate-900 dark:text-white outline-none focus:border-indigo-500"
              />
              <button
                type="button"
                onClick={() => persistFlags(ff, `Free Mains Tests Count saved: ${getNum('mainsFreeTestsCount', 0)}`)}
                className="px-3 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-xl cursor-pointer"
              >
                Apply
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-black text-slate-800 dark:text-white block">
              📄 Max Answer Copy PDF Size (MB)
            </label>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Student maximum kitne MB tak ki answer copy PDF upload kar sakta hai? (Default: 50 MB)
            </p>
            <div className="flex items-center gap-2 pt-1">
              <input
                type="number"
                min={5}
                max={150}
                value={getNum('mainsMaxFileSizeMb', 50)}
                onChange={e => updateNumberFlag('mainsMaxFileSizeMb', Math.max(1, Number(e.target.value)))}
                className="w-28 px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-white/15 rounded-xl text-sm font-black text-slate-900 dark:text-white outline-none focus:border-indigo-500"
              />
              <button
                type="button"
                onClick={() => persistFlags(ff, `Max PDF Upload Size saved: ${getNum('mainsMaxFileSizeMb', 50)} MB`)}
                className="px-3 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-xl cursor-pointer"
              >
                Apply
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {mainsToggles.map(renderToggleCard)}
        </div>
      </div>

      {/* SECTION 2: PRELIMS & CBT EXAM ENGINE CONTROLS */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 p-6 sm:p-8 rounded-3xl shadow-sm space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 dark:border-white/10 pb-4">
          <div>
            <h3 className="font-heading font-extrabold text-slate-900 dark:text-white text-lg flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-amber-500" />
              <span>Prelims &amp; CBT Exam Engine Rules</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Prelims mock tests ke free demo count, retake rules, instant results, proctoring aur anti-cheat switches manage karein.
            </p>
          </div>
          <span className="px-3 py-1 bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 rounded-full text-[10px] font-black uppercase tracking-wider shrink-0 w-fit">
            Live CBT Sync
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-amber-500/5 border border-amber-500/20 space-y-1.5">
          <label className="text-xs font-black text-slate-800 dark:text-white block">
            🎁 Free Prelims Demo Tests Per Series (First N Tests Free)
          </label>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Har Prelims test series ke shuru ke kitne mock tests sabhi students ke liye free demo rahenge? (Default: 1)
          </p>
          <div className="flex items-center gap-2 pt-1">
            <input
              type="number"
              min={0}
              max={50}
              value={getNum('prelimsFreeTestsCount', 1)}
              onChange={e => updateNumberFlag('prelimsFreeTestsCount', Math.max(0, Number(e.target.value)))}
              className="w-28 px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-white/15 rounded-xl text-sm font-black text-slate-900 dark:text-white outline-none focus:border-amber-500"
            />
            <button
              type="button"
              onClick={() => persistFlags(ff, `Free Prelims Demo Tests Count saved: ${getNum('prelimsFreeTestsCount', 1)}`)}
              className="px-3 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-black rounded-xl cursor-pointer"
            >
              Apply
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {prelimsToggles.map(renderToggleCard)}
        </div>
      </div>

      {/* SECTION 3: PLATFORM ACCESS, SECURITY & CMS MODULES */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 p-6 sm:p-8 rounded-3xl shadow-sm space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 dark:border-white/10 pb-4">
          <div>
            <h3 className="font-heading font-extrabold text-slate-900 dark:text-white text-lg flex items-center gap-2">
              <Shield className="w-5 h-5 text-purple-500" />
              <span>Platform Access, Security &amp; Feature Toggles</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Registration, student chat, book orders, anti-copy protection, watermark, aur maintenance mode control karein.
            </p>
          </div>
          <span className="px-3 py-1 bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20 rounded-full text-[10px] font-black uppercase tracking-wider shrink-0 w-fit flex items-center gap-1">
            <Lock className="w-3 h-3" /> Enterprise Controls
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {platformToggles.map(renderToggleCard)}
        </div>
      </div>

      {/* Quick Info Footer */}
      <div className="p-4 rounded-2xl bg-slate-100 dark:bg-slate-900/60 border border-slate-200 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-400">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-blue-500 shrink-0" />
          <span>Saare toggles aur numeric rules MySQL <code className="font-mono text-[11px]">settings.featureFlags</code> me live save hote hain aur turant apply ho jaate hain.</span>
        </div>
        <div className="flex items-center gap-1.5 text-amber-600 dark:text-amber-400 font-bold shrink-0">
          <Zap className="w-3.5 h-3.5" />
          <span>No Code Change Needed</span>
        </div>
      </div>
    </div>
  );
}

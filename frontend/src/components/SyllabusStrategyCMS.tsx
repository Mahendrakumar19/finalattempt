/* eslint-disable @next/next/no-img-element */
'use client';

import { useState, useEffect, useCallback } from 'react';
import { Edit2, Trash2, GraduationCap, FileText, Target } from 'lucide-react';
import MediaPicker from './MediaPicker';
import RichTextEditor from './RichTextEditor';
import { adminFetch, adminHeaders } from '@/utils/adminAuth';
import { notify } from '@/utils/notify';

interface Exam {
  id: string;
  name: string;
  code: string;
  slug: string;
  description?: string;
  logoMediaId?: string | null;
  logoUrl?: string | null;
  logo?: { storagePath: string } | null;
  displayOrder: number;
}

interface SyllabusItem {
  id: string;
  examId: string;
  exam: Exam;
  title?: string;
  slug?: string;
  stage: 'PRELIMS' | 'MAINS' | 'INTERVIEW';
  version: string;
  mediaId: string;
  fileMedia?: { storagePath: string; originalName: string } | null;
  featuredImageMediaId?: string | null;
  featuredImage?: { storagePath: string } | null;
  attachmentMediaId?: string | null;
  attachment?: { storagePath: string; originalName: string } | null;
  videoUrl?: string | null;
  ctaText?: string | null;
  ctaUrl?: string | null;
  description?: string;
  lastUpdated: string;
  sortOrder: number;
  publish_target?: 'both' | 'english' | 'hindi' | string;
  language?: string;
}

interface StrategyBlock {
  id: string;
  title: string;
  slug: string;
  content: string;
  category: string;
  featuredImageMediaId?: string | null;
  featuredImage?: { storagePath: string } | null;
  attachmentMediaId?: string | null;
  attachment?: { storagePath: string; originalName: string } | null;
  videoUrl?: string | null;
  ctaText?: string | null;
  ctaUrl?: string | null;
  sortOrder: number;
  publish_target?: 'both' | 'english' | 'hindi' | string;
  language?: string;
}

interface CompanyValue {
  id: string;
  type: 'MISSION' | 'VISION' | 'CORE_VALUES';
  title: string;
  content: string;
}

type SubTabType = 'exams' | 'syllabus' | 'strategy' | 'values';

export default function SyllabusStrategyCMS({ defaultTab = 'exams' }: { defaultTab?: SubTabType }) {
  const [activeSubTab, setActiveSubTab] = useState<SubTabType>(() => {
    if (typeof window !== 'undefined') {
      try {
        const urlParams = new URLSearchParams(window.location.search);
        const urlSub = urlParams.get('subtab') as SubTabType | null;
        const savedSub = localStorage.getItem('syllabus_cms_subtab') as SubTabType | null;
        const validSub = urlSub || savedSub || defaultTab;
        if (validSub && ['exams', 'syllabus', 'strategy', 'values'].includes(validSub)) {
          return validSub;
        }
      } catch {
        // fallback
      }
    }
    return defaultTab;
  });

  useEffect(() => {
    if (typeof window !== 'undefined' && activeSubTab) {
      try {
        localStorage.setItem('syllabus_cms_subtab', activeSubTab);
        const url = new URL(window.location.href);
        if (url.searchParams.get('subtab') !== activeSubTab) {
          url.searchParams.set('subtab', activeSubTab);
          window.history.replaceState(null, '', url.pathname + url.search);
        }
      } catch {
        // ignore
      }
    }
  }, [activeSubTab]);

  // Data lists
  const [exams, setExams] = useState<Exam[]>([]);
  const [syllabusList, setSyllabusList] = useState<SyllabusItem[]>([]);
  const [strategyBlocks, setStrategyBlocks] = useState<StrategyBlock[]>([]);
  const [companyValues, setCompanyValues] = useState<CompanyValue[]>([]);

  // Modals / forms visibility
  const [showPicker, setShowPicker] = useState(false);
  const [pickerTarget, setPickerTarget] = useState<string | null>(null);

  // Form states
  const [examForm, setExamForm] = useState({ id: '', name: '', code: '', slug: '', description: '', displayOrder: 0, logoMediaId: '', logoUrl: '' });
  const [syllabusForm, setSyllabusForm] = useState<{
    id: string;
    examId: string;
    title: string;
    slug: string;
    stage: 'PRELIMS' | 'MAINS' | 'INTERVIEW';
    version: string;
    mediaId: string;
    featuredImageMediaId: string;
    attachmentMediaId: string;
    videoUrl: string;
    ctaText: string;
    ctaUrl: string;
    description: string;
    sortOrder: number;
    publish_target: string;
    language: string;
  }>({ id: '', examId: '', title: '', slug: '', stage: 'PRELIMS', version: '1.0', mediaId: '', featuredImageMediaId: '', attachmentMediaId: '', videoUrl: '', ctaText: '', ctaUrl: '', description: '', sortOrder: 0, publish_target: 'both', language: 'en' });
  const [strategyForm, setStrategyForm] = useState({ id: '', title: '', slug: '', content: '', category: 'Beginner Strategy', featuredImageMediaId: '', attachmentMediaId: '', videoUrl: '', ctaText: '', ctaUrl: '', sortOrder: 0, publish_target: 'both', language: 'en' });
  
  const [editingValueType, setEditingValueType] = useState<string | null>(null);
  const [valueContent, setValueContent] = useState('');
  const [valueTitle, setValueTitle] = useState('');

  const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000';

  const fetchData = useCallback(async () => {
    try {
      const exRes = await fetch(`${BACKEND_URL}/api/syllabus-strategy/exams`);
      const exData = await exRes.json();
      if (exData.success) {
        const sorted = (exData.data || []).sort((a: Exam, b: Exam) =>
          (a.code || '').localeCompare(b.code || '', undefined, { numeric: true, sensitivity: 'base' })
        );
        setExams(sorted);
      }

      const syRes = await fetch(`${BACKEND_URL}/api/syllabus-strategy/syllabus?includeDrafts=true`, { headers: adminHeaders() });
      const syData = await syRes.json();
      if (syData.success) setSyllabusList(syData.data);

      const stRes = await fetch(`${BACKEND_URL}/api/syllabus-strategy/strategy?includeDrafts=true`, { headers: adminHeaders() });
      const stData = await stRes.json();
      if (stData.success) setStrategyBlocks(stData.data);

      const valRes = await fetch(`${BACKEND_URL}/api/syllabus-strategy/company-values`);
      const valData = await valRes.json();
      if (valData.success) setCompanyValues(valData.data);
    } catch (err) {
      console.error(err);
    }
  }, [BACKEND_URL]);

  useEffect(() => {
    let ignore = false;
    const load = async () => {
      try {
        const exRes = await fetch(`${BACKEND_URL}/api/syllabus-strategy/exams`);
        const exData = await exRes.json();
        if (!ignore && exData.success) {
          const sorted = (exData.data || []).sort((a: Exam, b: Exam) =>
            (a.code || '').localeCompare(b.code || '', undefined, { numeric: true, sensitivity: 'base' })
          );
          setExams(sorted);
        }

        const syRes = await fetch(`${BACKEND_URL}/api/syllabus-strategy/syllabus?includeDrafts=true`, { headers: adminHeaders() });
        const syData = await syRes.json();
        if (!ignore && syData.success) setSyllabusList(syData.data);

        const stRes = await fetch(`${BACKEND_URL}/api/syllabus-strategy/strategy?includeDrafts=true`, { headers: adminHeaders() });
        const stData = await stRes.json();
        if (!ignore && stData.success) setStrategyBlocks(stData.data);

        const valRes = await fetch(`${BACKEND_URL}/api/syllabus-strategy/company-values`);
        const valData = await valRes.json();
        if (!ignore && valData.success) setCompanyValues(valData.data);
      } catch (err) {
        console.error(err);
      }
    };
    load();
    return () => {
      ignore = true;
    };
  }, [BACKEND_URL, activeSubTab]);

  const handleSaveExam = async (e: React.FormEvent) => {
    e.preventDefault();
    const method = examForm.id ? 'PUT' : 'POST';
    const url = examForm.id ? `${BACKEND_URL}/api/syllabus-strategy/exams/${examForm.id}` : `${BACKEND_URL}/api/syllabus-strategy/exams`;

    try {
      const res = await adminFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(examForm)
      });
      const data = await res.json();
      if (data.success) {
        setExamForm({ id: '', name: '', code: '', slug: '', description: '', displayOrder: 0, logoMediaId: '', logoUrl: '' });
        fetchData();
        notify('Exam saved successfully!');
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleSaveSyllabus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!syllabusForm.examId || !syllabusForm.mediaId) {
      notify('Exam and PDF Media file are required.');
      return;
    }
    const method = syllabusForm.id ? 'PUT' : 'POST';
    const url = syllabusForm.id ? `${BACKEND_URL}/api/syllabus-strategy/syllabus/${syllabusForm.id}` : `${BACKEND_URL}/api/syllabus-strategy/syllabus`;

    try {
      const res = await adminFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(syllabusForm)
      });
      const data = await res.json();
      if (data.success) {
        setSyllabusForm({ id: '', examId: '', title: '', slug: '', stage: 'PRELIMS', version: '1.0', mediaId: '', featuredImageMediaId: '', attachmentMediaId: '', videoUrl: '', ctaText: '', ctaUrl: '', description: '', sortOrder: 0, publish_target: 'both', language: 'en' });
        fetchData();
        notify('Syllabus saved successfully!');
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleSaveStrategy = async (e: React.FormEvent) => {
    e.preventDefault();
    const method = strategyForm.id ? 'PUT' : 'POST';
    const url = strategyForm.id ? `${BACKEND_URL}/api/syllabus-strategy/strategy/${strategyForm.id}` : `${BACKEND_URL}/api/syllabus-strategy/strategy`;

    try {
      const res = await adminFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(strategyForm)
      });
      const data = await res.json();
      if (data.success) {
        setStrategyForm({ id: '', title: '', slug: '', content: '', category: 'Beginner Strategy', featuredImageMediaId: '', attachmentMediaId: '', videoUrl: '', ctaText: '', ctaUrl: '', sortOrder: 0, publish_target: 'both', language: 'en' });
        fetchData();
        notify('Strategy saved successfully!');
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleSaveValue = async () => {
    if (!editingValueType) return;
    try {
      const res = await adminFetch(`${BACKEND_URL}/api/syllabus-strategy/company-values`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: editingValueType, title: valueTitle, content: valueContent })
      });
      const data = await res.json();
      if (data.success) {
        setEditingValueType(null);
        fetchData();
        notify('Company Value updated!');
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteItem = async (type: 'exam' | 'syllabus' | 'strategy', id: string) => {
    if (!confirm('Are you sure you want to delete this item?')) return;
    try {
      const res = await adminFetch(`${BACKEND_URL}/api/syllabus-strategy/${type}/${id}`, {
        method: 'DELETE'
      });
      const data = await res.json();
      if (data.success) {
        fetchData();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const selectMedia = (_url: string, item: { id: string }) => {
    if (pickerTarget === 'examLogo') {
      setExamForm(prev => ({ ...prev, logoMediaId: item.id }));
    } else if (pickerTarget === 'syllabusPdf') {
      setSyllabusForm(prev => ({ ...prev, mediaId: item.id }));
    } else if (pickerTarget === 'syllabusImg') {
      setSyllabusForm(prev => ({ ...prev, featuredImageMediaId: item.id }));
    } else if (pickerTarget === 'syllabusDoc') {
      setSyllabusForm(prev => ({ ...prev, attachmentMediaId: item.id }));
    } else if (pickerTarget === 'strategyImg') {
      setStrategyForm(prev => ({ ...prev, featuredImageMediaId: item.id }));
    } else if (pickerTarget === 'strategyDoc') {
      setStrategyForm(prev => ({ ...prev, attachmentMediaId: item.id }));
    }
    setShowPicker(false);
  };

  return (
    <div className="space-y-6">
      
      {/* Sub Navigation */}
      <div className="flex flex-wrap bg-slate-100 dark:bg-slate-900/60 p-1 border border-slate-200 dark:border-white/10 rounded-2xl w-fit max-w-full text-xs font-bold text-slate-600 dark:text-slate-300">
        {[
          { id: 'exams' as const, label: 'Exams Directory', icon: GraduationCap },
          { id: 'syllabus' as const, label: 'Syllabus Files', icon: FileText },
          { id: 'strategy' as const, label: 'Strategy CMS', icon: Target }
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setActiveSubTab(t.id)}
              className={`px-5 py-2.5 rounded-xl cursor-pointer transition-all flex items-center gap-2 ${activeSubTab === t.id ? 'bg-blue-600 text-white shadow-xs' : 'hover:text-slate-900 dark:hover:text-white'}`}
            >
              <Icon className="w-4 h-4" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Content: EXAMS */}
      {activeSubTab === 'exams' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 items-start">
          <form onSubmit={handleSaveExam} className="xl:col-span-4 bg-white border p-6 rounded-3xl space-y-4">
            <h4 className="font-heading font-black text-sm text-slate-900">{examForm.id ? 'Edit Exam' : 'Create Exam'}</h4>
            
            <div className="space-y-1">
              <label className="text-[10px] font-bold text-slate-400 uppercase">Exam Name</label>
              <input
                type="text"
                placeholder="e.g. 72nd BPSC Combined Competitive Exam"
                value={examForm.name}
                onChange={(e) => setExamForm({ ...examForm, name: e.target.value })}
                className="w-full px-3 py-2 text-xs border bg-slate-50 rounded-xl outline-none"
                required
              />
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-bold text-slate-400 uppercase">Exam Code</label>
              <input
                type="text"
                placeholder="e.g. BPSC-72"
                value={examForm.code}
                onChange={(e) => setExamForm({ ...examForm, code: e.target.value })}
                className="w-full px-3 py-2 text-xs border bg-slate-50 rounded-xl outline-none"
                required
              />
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-bold text-slate-400 uppercase">Slug</label>
              <input
                type="text"
                placeholder="e.g. bpsc-72"
                value={examForm.slug}
                onChange={(e) => setExamForm({ ...examForm, slug: e.target.value })}
                className="w-full px-3 py-2 text-xs border bg-slate-50 rounded-xl outline-none"
                required
              />
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-bold text-slate-400 uppercase">Description (Rich Text)</label>
              <RichTextEditor
                value={examForm.description || ''}
                onChange={(html) => setExamForm({ ...examForm, description: html })}
              />
            </div>

            <div className="space-y-2 p-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-2xl">
              <label className="text-[10px] font-bold text-blue-600 dark:text-blue-400 uppercase block">Exam Logo Image Box</label>
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-white/10 flex items-center justify-center overflow-hidden p-1 shrink-0 shadow-2xs">
                  {examForm.logoUrl ? (
                    <img src={examForm.logoUrl} alt="Logo" className="w-full h-full object-contain" />
                  ) : (
                    <span className="text-[9px] font-bold text-slate-400">No Logo</span>
                  )}
                </div>
                <div className="flex-1 space-y-1.5">
                  <input
                    type="text"
                    placeholder="Image URL (or pick/upload below)"
                    value={examForm.logoUrl}
                    onChange={(e) => setExamForm({ ...examForm, logoUrl: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs border bg-white rounded-xl outline-none font-medium"
                  />
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        const reader = new FileReader();
                        reader.onload = (ev) => {
                          if (ev.target?.result) {
                            setExamForm({ ...examForm, logoUrl: ev.target.result as string });
                          }
                        };
                        reader.readAsDataURL(file);
                      }
                    }}
                    className="w-full text-[10px] text-slate-500 file:mr-2 file:py-0.5 file:px-2.5 file:rounded-lg file:border-0 file:text-[10px] file:font-bold file:bg-amber-500 file:text-slate-950 hover:file:bg-amber-600 cursor-pointer"
                  />
                </div>
              </div>

              <div className="flex gap-2 pt-1">
                <input
                  type="text"
                  placeholder="DAM Media ID"
                  value={examForm.logoMediaId}
                  className="w-full px-2.5 py-1 text-[11px] border bg-slate-100 rounded-lg outline-none font-mono"
                  readOnly
                />
                <button
                  type="button"
                  onClick={() => { setPickerTarget('examLogo'); setShowPicker(true); }}
                  className="btn-outline px-2.5 text-[11px] shrink-0"
                >
                  Pick DAM
                </button>
              </div>
            </div>

            <button type="submit" className="w-full btn-primary text-xs py-2.5">Save Exam</button>
          </form>

          <div className="xl:col-span-8 bg-white border rounded-3xl overflow-hidden shadow-xs">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 font-bold text-slate-600">
                  <th className="p-4">Logo</th>
                  <th className="p-4">Name</th>
                  <th className="p-4">Code</th>
                  <th className="p-4">Actions</th>
                </tr>
              </thead>
              <tbody>
                {exams.map((ex) => (
                  <tr key={ex.id} className="border-b border-slate-100 hover:bg-slate-50/50">
                    <td className="p-4">
                      {ex.logoUrl ? (
                        <div className="w-8 h-8 rounded-lg bg-white border border-slate-200 overflow-hidden p-0.5 shadow-2xs">
                          <img src={ex.logoUrl} alt={ex.name} className="w-full h-full object-contain" />
                        </div>
                      ) : ex.logo ? (
                        <img src={`${BACKEND_URL}/${ex.logo.storagePath}`} alt={ex.name} className="w-8 h-8 object-contain" />
                      ) : (
                        <span>-</span>
                      )}
                    </td>
                    <td className="p-4 font-bold">{ex.name}</td>
                    <td className="p-4 font-mono">{ex.code}</td>
                    <td className="p-4 flex gap-2">
                      <button onClick={() => setExamForm({ id: ex.id, name: ex.name, code: ex.code, slug: ex.slug, description: ex.description || '', displayOrder: ex.displayOrder, logoMediaId: ex.logoMediaId || '', logoUrl: ex.logoUrl || '' })} className="p-1 bg-slate-50 rounded hover:bg-slate-100">
                        <Edit2 className="w-3.5 h-3.5 text-slate-500" />
                      </button>
                      <button onClick={() => handleDeleteItem('exam', ex.id)} className="p-1 bg-slate-50 rounded hover:bg-red-50">
                        <Trash2 className="w-3.5 h-3.5 text-red-500" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab Content: SYLLABUS */}
      {activeSubTab === 'syllabus' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 items-start">
          <form onSubmit={handleSaveSyllabus} className="xl:col-span-5 bg-white border p-6 rounded-3xl space-y-4">
            <h4 className="font-heading font-black text-sm text-slate-900">{syllabusForm.id ? 'Edit Syllabus Entry' : 'Add Syllabus Entry'}</h4>

            <div className="space-y-1">
              <label className="text-[10px] font-bold text-slate-400 uppercase">Target Exam</label>
              <select
                value={syllabusForm.examId}
                onChange={(e) => setSyllabusForm({ ...syllabusForm, examId: e.target.value })}
                className="w-full px-3 py-2 text-xs border bg-slate-50 rounded-xl outline-none font-bold"
                required
              >
                <option value="">Select Exam</option>
                {exams.map((ex) => (
                  <option key={ex.id} value={ex.id}>{ex.name}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-bold text-slate-400 uppercase">Title</label>
              <input
                type="text"
                placeholder="e.g. BPSC 72nd Prelims Syllabus 2025"
                value={syllabusForm.title}
                onChange={(e) => setSyllabusForm({ ...syllabusForm, title: e.target.value })}
                className="w-full px-3 py-2 text-xs border bg-slate-50 rounded-xl outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-bold text-slate-400 uppercase">Slug</label>
              <input
                type="text"
                placeholder="e.g. bpsc-72-prelims-syllabus"
                value={syllabusForm.slug}
                onChange={(e) => setSyllabusForm({ ...syllabusForm, slug: e.target.value })}
                className="w-full px-3 py-2 text-xs border bg-slate-50 rounded-xl outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase">Stage</label>
                <select
                  value={syllabusForm.stage}
                  onChange={(e) => setSyllabusForm({ ...syllabusForm, stage: e.target.value as 'PRELIMS' | 'MAINS' | 'INTERVIEW' })}
                  className="w-full px-3 py-2 text-xs border bg-slate-50 rounded-xl outline-none font-bold"
                >
                  {(['PRELIMS', 'MAINS', 'INTERVIEW'] as const).map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase">Version</label>
                <input
                  type="text"
                  placeholder="e.g. 2025-v1"
                  value={syllabusForm.version}
                  onChange={(e) => setSyllabusForm({ ...syllabusForm, version: e.target.value })}
                  className="w-full px-3 py-2 text-xs border bg-slate-50 rounded-xl outline-none"
                />
              </div>
            </div>

            <div className="p-3 bg-blue-600/5 border border-blue-600/20 rounded-2xl space-y-2">
              <label className="text-[10px] text-blue-600 dark:text-blue-400 font-black uppercase">Publish Destination Page</label>
              <select
                value={syllabusForm.publish_target || 'both'}
                onChange={(e) => setSyllabusForm({ ...syllabusForm, publish_target: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-blue-600/30 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl outline-none font-bold cursor-pointer"
              >
                <option value="both">Both Portals (/syllabus-strategy & /syllabus-strategy-hindi)</option>
                <option value="hindi">Hindi Portal Only (/syllabus-strategy-hindi)</option>
                <option value="english">English Portal Only (/syllabus-strategy)</option>
              </select>
              <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300 font-medium">
                <span>Destination:</span>
                {syllabusForm.publish_target === 'hindi' ? (
                  <span className="font-bold text-orange-600">Hindi Portal (/syllabus-strategy-hindi)</span>
                ) : syllabusForm.publish_target === 'english' ? (
                  <span className="font-bold text-blue-600">English Portal (/syllabus-strategy)</span>
                ) : (
                  <span className="font-bold text-emerald-600">Both English & Hindi Portals</span>
                )}
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-bold text-slate-400 uppercase">Description / Paper Notes (Rich Text)</label>
              <RichTextEditor
                label="Syllabus Description & Notes"
                value={syllabusForm.description || ''}
                onChange={(html) => setSyllabusForm({ ...syllabusForm, description: html })}
              />
            </div>

            <div className="space-y-2">
              <label className="text-[10px] font-bold text-slate-400 uppercase block">Syllabus PDF File (DAM)</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Linked PDF media ID"
                  value={syllabusForm.mediaId}
                  className="w-full px-3 py-2 text-xs border bg-slate-100 rounded-xl outline-none"
                  readOnly
                  required
                />
                <button
                  type="button"
                  onClick={() => { setPickerTarget('syllabusPdf'); setShowPicker(true); }}
                  className="btn-outline px-3 text-xs"
                >
                  Pick
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-[10px] font-bold text-slate-400 uppercase block">Featured Image (DAM)</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Featured WebP Image ID"
                  value={syllabusForm.featuredImageMediaId}
                  className="w-full px-3 py-2 text-xs border bg-slate-100 rounded-xl outline-none"
                  readOnly
                />
                <button
                  type="button"
                  onClick={() => { setPickerTarget('syllabusImg'); setShowPicker(true); }}
                  className="btn-outline px-3 text-xs"
                >
                  Pick
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-[10px] font-bold text-slate-400 uppercase block">Additional Attachment File (DAM)</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Attachment PDF/ZIP Media ID"
                  value={syllabusForm.attachmentMediaId}
                  className="w-full px-3 py-2 text-xs border bg-slate-100 rounded-xl outline-none"
                  readOnly
                />
                <button
                  type="button"
                  onClick={() => { setPickerTarget('syllabusDoc'); setShowPicker(true); }}
                  className="btn-outline px-3 text-xs"
                >
                  Pick
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-bold text-slate-400 uppercase">Video URL</label>
              <input
                type="url"
                placeholder="Optional YouTube Video link"
                value={syllabusForm.videoUrl || ''}
                onChange={(e) => setSyllabusForm({ ...syllabusForm, videoUrl: e.target.value })}
                className="w-full px-3 py-2 text-xs border bg-slate-50 rounded-xl outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase">CTA Text</label>
                <input
                  type="text"
                  placeholder="e.g. Download Syllabus"
                  value={syllabusForm.ctaText || ''}
                  onChange={(e) => setSyllabusForm({ ...syllabusForm, ctaText: e.target.value })}
                  className="w-full px-3 py-2 text-xs border bg-slate-50 rounded-xl outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase">CTA URL</label>
                <input
                  type="text"
                  placeholder="e.g. /syllabus-strategy"
                  value={syllabusForm.ctaUrl || ''}
                  onChange={(e) => setSyllabusForm({ ...syllabusForm, ctaUrl: e.target.value })}
                  className="w-full px-3 py-2 text-xs border bg-slate-50 rounded-xl outline-none"
                />
              </div>
            </div>

            <button type="submit" className="w-full btn-primary text-xs py-2.5">Save Syllabus</button>
          </form>

          <div className="xl:col-span-7 space-y-3">
            <div className="flex items-center justify-between px-1">
              <h4 className="font-heading font-black text-sm text-slate-900 flex items-center gap-2">
                <span>Existing Syllabus Entries</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-50 text-blue-600 font-mono font-bold border border-blue-200">
                  {syllabusList.length}
                </span>
              </h4>
            </div>

            {syllabusList.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 bg-white border border-dashed rounded-3xl">
                No syllabus entries created yet.
              </div>
            ) : (
              <div className="space-y-3 max-h-[calc(100vh-180px)] overflow-y-auto pr-1">
                {syllabusList.map((sy) => {
                  const target = sy.publish_target || 'both';
                  return (
                    <div
                      key={sy.id}
                      className="p-4 bg-white border border-slate-200 hover:border-blue-500/50 rounded-2xl shadow-xs transition-all space-y-2.5 relative"
                    >
                      {/* Top row: Badges + Action Buttons (ALWAYS VISIBLE, NEVER CUT OFF) */}
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-slate-900 text-white font-mono">
                            {sy.exam?.name || 'EXAM'}
                          </span>
                          <span className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider ${
                            sy.stage === 'PRELIMS' ? 'bg-blue-100 text-blue-700' : sy.stage === 'MAINS' ? 'bg-violet-100 text-violet-700' : 'bg-amber-100 text-amber-700'
                          }`}>
                            {sy.stage}
                          </span>
                          {target === 'hindi' ? (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-orange-100 text-orange-700 border border-orange-200">
                              Hindi Only
                            </span>
                          ) : target === 'english' ? (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-100 text-blue-700 border border-blue-200">
                              English Only
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 text-emerald-700 border border-emerald-200">
                              Both Portals
                            </span>
                          )}
                          {sy.version && (
                            <span className="text-[10px] font-mono text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                              v{sy.version}
                            </span>
                          )}
                        </div>

                        {/* Action Buttons: Edit & Delete clearly visible and prominent */}
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setSyllabusForm({
                              id: sy.id,
                              examId: sy.examId,
                              title: sy.title || '',
                              slug: sy.slug || '',
                              stage: sy.stage,
                              version: sy.version,
                              mediaId: sy.mediaId,
                              featuredImageMediaId: sy.featuredImageMediaId || '',
                              attachmentMediaId: sy.attachmentMediaId || '',
                              videoUrl: sy.videoUrl || '',
                              ctaText: sy.ctaText || '',
                              ctaUrl: sy.ctaUrl || '',
                              description: sy.description || '',
                              sortOrder: sy.sortOrder,
                              publish_target: sy.publish_target || 'both',
                              language: sy.language || 'en'
                            })}
                            className="px-2.5 py-1.5 bg-slate-100 hover:bg-amber-500 hover:text-slate-950 text-slate-700 rounded-lg text-xs font-bold flex items-center gap-1 transition-all cursor-pointer shadow-2xs"
                            title="Edit Syllabus"
                          >
                            <Edit2 className="w-3.5 h-3.5 text-slate-500 hover:text-slate-950" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteItem('syllabus', sy.id)}
                            className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-600 hover:text-white text-rose-600 rounded-lg text-xs font-bold flex items-center gap-1 transition-all cursor-pointer shadow-2xs"
                            title="Delete Syllabus"
                          >
                            <Trash2 className="w-3.5 h-3.5 text-rose-500 hover:text-white" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </div>

                      {/* Title & File details */}
                      <div className="pt-0.5">
                        <h5 className="font-heading font-black text-sm text-slate-900 leading-snug">
                          {sy.title || sy.fileMedia?.originalName || 'Syllabus PDF'}
                        </h5>
                        <div className="flex items-center gap-3 text-[11px] text-slate-500 mt-1 flex-wrap">
                          {sy.fileMedia?.originalName && (
                            <span className="font-mono text-slate-500 truncate max-w-xs">
                              📄 {sy.fileMedia.originalName}
                            </span>
                          )}
                          {sy.slug && (
                            <span className="font-mono text-slate-400">
                              🔗 /{sy.slug}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab Content: STRATEGY */}
      {activeSubTab === 'strategy' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 items-start">
          <form onSubmit={handleSaveStrategy} className="xl:col-span-5 bg-white border p-6 rounded-3xl space-y-4">
            <h4 className="font-heading font-black text-sm text-slate-900">{strategyForm.id ? 'Edit Strategy Block' : 'Add Strategy Block'}</h4>

            <div className="space-y-1">
              <label className="text-[10px] font-bold text-slate-400 uppercase">Title</label>
              <input
                type="text"
                placeholder="e.g. 3 Months Study Blueprint for Prelims"
                value={strategyForm.title}
                onChange={(e) => setStrategyForm({ ...strategyForm, title: e.target.value })}
                className="w-full px-3 py-2 text-xs border bg-slate-50 rounded-xl outline-none"
                required
              />
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-bold text-slate-400 uppercase">Slug</label>
              <input
                type="text"
                placeholder="e.g. 3-months-blueprint"
                value={strategyForm.slug}
                onChange={(e) => setStrategyForm({ ...strategyForm, slug: e.target.value })}
                className="w-full px-3 py-2 text-xs border bg-slate-50 rounded-xl outline-none"
                required
              />
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-bold text-slate-400 uppercase">Category</label>
              <select
                value={strategyForm.category}
                onChange={(e) => setStrategyForm({ ...strategyForm, category: e.target.value })}
                className="w-full px-3 py-2 text-xs border bg-slate-50 rounded-xl outline-none font-bold"
              >
                {['Beginner Strategy', '3 Month Plan', '6 Month Plan', '1 Year Plan', 'Book List', 'Time Management', 'Revision Strategy', 'Answer Writing', 'Interview Strategy', 'Test Series Strategy'].map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div className="p-3 bg-blue-600/5 border border-blue-600/20 rounded-2xl space-y-2">
              <label className="text-[10px] text-blue-600 dark:text-blue-400 font-black uppercase">Publish Destination Page</label>
              <select
                value={strategyForm.publish_target || 'both'}
                onChange={(e) => setStrategyForm({ ...strategyForm, publish_target: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-blue-600/30 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl outline-none font-bold cursor-pointer"
              >
                <option value="both">Both Portals (/syllabus-strategy & /syllabus-strategy-hindi)</option>
                <option value="hindi">Hindi Portal Only (/syllabus-strategy-hindi)</option>
                <option value="english">English Portal Only (/syllabus-strategy)</option>
              </select>
              <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300 font-medium">
                <span>Destination:</span>
                {strategyForm.publish_target === 'hindi' ? (
                  <span className="font-bold text-orange-600">Hindi Portal (/syllabus-strategy-hindi)</span>
                ) : strategyForm.publish_target === 'english' ? (
                  <span className="font-bold text-blue-600">English Portal (/syllabus-strategy)</span>
                ) : (
                  <span className="font-bold text-emerald-600">Both English & Hindi Portals</span>
                )}
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-bold text-slate-400 uppercase">Content (Rich Text)</label>
              <RichTextEditor
                value={strategyForm.content || ''}
                onChange={(html) => setStrategyForm({ ...strategyForm, content: html })}
              />
            </div>

            <div className="space-y-2">
              <label className="text-[10px] font-bold text-slate-400 uppercase block">Featured Image (DAM)</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Featured WebP Image ID"
                  value={strategyForm.featuredImageMediaId}
                  className="w-full px-3 py-2 text-xs border bg-slate-100 rounded-xl outline-none"
                  readOnly
                />
                <button
                  type="button"
                  onClick={() => { setPickerTarget('strategyImg'); setShowPicker(true); }}
                  className="btn-outline px-3 text-xs"
                >
                  Pick
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-[10px] font-bold text-slate-400 uppercase block">Booklist Attachment File (DAM)</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Attachment PDF/ZIP Media ID"
                  value={strategyForm.attachmentMediaId}
                  className="w-full px-3 py-2 text-xs border bg-slate-100 rounded-xl outline-none"
                  readOnly
                />
                <button
                  type="button"
                  onClick={() => { setPickerTarget('strategyDoc'); setShowPicker(true); }}
                  className="btn-outline px-3 text-xs"
                >
                  Pick
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-bold text-slate-400 uppercase">Video URL</label>
              <input
                type="url"
                placeholder="Optional YouTube Video link"
                value={strategyForm.videoUrl || ''}
                onChange={(e) => setStrategyForm({ ...strategyForm, videoUrl: e.target.value })}
                className="w-full px-3 py-2 text-xs border bg-slate-50 rounded-xl outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase">CTA Text</label>
                <input
                  type="text"
                  placeholder="e.g. Enroll Now"
                  value={strategyForm.ctaText || ''}
                  onChange={(e) => setStrategyForm({ ...strategyForm, ctaText: e.target.value })}
                  className="w-full px-3 py-2 text-xs border bg-slate-50 rounded-xl outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase">CTA Url</label>
                <input
                  type="text"
                  placeholder="e.g. /courses"
                  value={strategyForm.ctaUrl || ''}
                  onChange={(e) => setStrategyForm({ ...strategyForm, ctaUrl: e.target.value })}
                  className="w-full px-3 py-2 text-xs border bg-slate-50 rounded-xl outline-none"
                />
              </div>
            </div>

            <button type="submit" className="w-full btn-primary text-xs py-2.5">Save Strategy Block</button>
          </form>

          <div className="xl:col-span-7 space-y-3">
            <div className="flex items-center justify-between px-1">
              <h4 className="font-heading font-black text-sm text-slate-900 flex items-center gap-2">
                <span>Existing Strategy Blocks</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-600 font-mono font-bold border border-emerald-200">
                  {strategyBlocks.length}
                </span>
              </h4>
            </div>

            {strategyBlocks.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 bg-white border border-dashed rounded-3xl">
                No strategy blocks created yet.
              </div>
            ) : (
              <div className="space-y-3 max-h-[calc(100vh-180px)] overflow-y-auto pr-1">
                {strategyBlocks.map((st) => {
                  const target = st.publish_target || 'both';
                  return (
                    <div
                      key={st.id}
                      className="p-4 bg-white border border-slate-200 hover:border-emerald-500/50 rounded-2xl shadow-xs transition-all space-y-2.5 relative"
                    >
                      {/* Top row: Badges + Action Buttons */}
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-slate-900 text-white font-mono">
                            {st.category}
                          </span>
                          {target === 'hindi' ? (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-orange-100 text-orange-700 border border-orange-200">
                              Hindi Only
                            </span>
                          ) : target === 'english' ? (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-100 text-blue-700 border border-blue-200">
                              English Only
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 text-emerald-700 border border-emerald-200">
                              Both Portals
                            </span>
                          )}
                        </div>

                        {/* Action Buttons: Edit & Delete clearly visible and prominent */}
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setStrategyForm({
                              id: st.id,
                              title: st.title,
                              slug: st.slug,
                              content: st.content,
                              category: st.category,
                              featuredImageMediaId: st.featuredImageMediaId || '',
                              attachmentMediaId: st.attachmentMediaId || '',
                              videoUrl: st.videoUrl || '',
                              ctaText: st.ctaText || '',
                              ctaUrl: st.ctaUrl || '',
                              sortOrder: st.sortOrder,
                              publish_target: st.publish_target || 'both',
                              language: st.language || 'en'
                            })}
                            className="px-2.5 py-1.5 bg-slate-100 hover:bg-amber-500 hover:text-slate-950 text-slate-700 rounded-lg text-xs font-bold flex items-center gap-1 transition-all cursor-pointer shadow-2xs"
                            title="Edit Strategy Block"
                          >
                            <Edit2 className="w-3.5 h-3.5 text-slate-500 hover:text-slate-950" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteItem('strategy', st.id)}
                            className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-600 hover:text-white text-rose-600 rounded-lg text-xs font-bold flex items-center gap-1 transition-all cursor-pointer shadow-2xs"
                            title="Delete Strategy Block"
                          >
                            <Trash2 className="w-3.5 h-3.5 text-rose-500 hover:text-white" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </div>

                      {/* Title & Slug */}
                      <div className="pt-0.5">
                        <h5 className="font-heading font-black text-sm text-slate-900 leading-snug">
                          {st.title}
                        </h5>
                        {st.slug && (
                          <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                            🔗 /{st.slug}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab Content: VALUES */}
      {activeSubTab === 'values' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {companyValues.map((val) => (
              <div key={val.id} className="bg-white border p-6 rounded-3xl space-y-4 shadow-xs relative">
                <h4 className="font-heading font-black text-sm text-slate-900">{val.title}</h4>
                <p className="text-xs text-slate-500 leading-relaxed font-semibold">{val.content}</p>
                <button
                  onClick={() => {
                    setEditingValueType(val.type);
                    setValueTitle(val.title);
                    setValueContent(val.content);
                  }}
                  className="btn-outline py-1.5 text-[10px] w-full text-center flex items-center justify-center gap-1.5 mt-4"
                >
                  <Edit2 className="w-3 h-3" />
                  <span>Edit Content</span>
                </button>
              </div>
            ))}
          </div>

          {editingValueType && (
            <div className="p-6 bg-amber-500/5 border border-amber-500/10 rounded-3xl max-w-xl space-y-4">
              <h4 className="font-heading font-black text-sm text-slate-900">Update Content for: {valueTitle}</h4>
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase">Section Title</label>
                <input
                  type="text"
                  value={valueTitle}
                  onChange={(e) => setValueTitle(e.target.value)}
                  className="w-full px-3 py-2 text-xs border bg-white rounded-xl outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase">Section Content (Rich Text)</label>
                <RichTextEditor
                  value={valueContent || ''}
                  onChange={(html) => setValueContent(html)}
                />
              </div>

              <div className="flex gap-2">
                <button onClick={handleSaveValue} className="btn-primary text-xs py-2 px-4">Update Value</button>
                <button onClick={() => setEditingValueType(null)} className="btn-outline text-xs py-2 px-4">Cancel</button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Media Picker Modal */}
      {showPicker && (
        <MediaPicker
          onSelect={selectMedia}
          onClose={() => setShowPicker(false)}
        />
      )}

    </div>
  );
}

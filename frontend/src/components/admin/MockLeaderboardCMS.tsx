'use client';

import { useState, useEffect, useCallback } from 'react';
import { Award, Search, Download, RefreshCw, Trash2, Users, Trophy, Clock } from 'lucide-react';
import { notify } from '@/utils/notify';

interface MockLeaderboardEntry {
  id: string;
  testId: string;
  name: string;
  phone: string;
  score: number;
  correct: number;
  wrong: number;
  skipped: number;
  time: number;
  ts: number;
  createdAt?: string;
}

interface MockLeaderboardCMSProps {
  getAdminAuthHeaders: () => Record<string, string>;
}

export default function MockLeaderboardCMS({ getAdminAuthHeaders }: MockLeaderboardCMSProps) {
  const [entries, setEntries] = useState<MockLeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [testFilter, setTestFilter] = useState<string>('ALL');

  const fetchEntries = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/mock-leaderboard', {
        headers: getAdminAuthHeaders(),
        credentials: 'include',
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || `HTTP ${res.status}`);
      }
      setEntries(Array.isArray(json.data) ? json.data : []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load student attempts.');
    } finally {
      setLoading(false);
    }
  }, [getAdminAuthHeaders]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchEntries();
    }, 0);
    return () => clearTimeout(timer);
  }, [fetchEntries]);

  const handleDelete = async (id: string) => {
    if (!confirm('Remove this submission from the leaderboard?')) return;
    try {
      const res = await fetch(`/api/admin/mock-leaderboard/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: getAdminAuthHeaders(),
        credentials: 'include',
      });
      const json = await res.json();
      if (json?.success) {
        setEntries((prev) => prev.filter((e) => e.id !== id));
      } else {
        notify(json?.error || 'Failed to delete entry.');
      }
    } catch {
      notify('Network error deleting entry.');
    }
  };

  const uniqueTests = Array.from(new Set(entries.map((e) => e.testId).filter(Boolean)));

  const filtered = entries.filter((e) => {
    if (testFilter !== 'ALL' && e.testId !== testFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        (e.name || '').toLowerCase().includes(q) ||
        (e.phone || '').toLowerCase().includes(q) ||
        (e.testId || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const topScore = filtered.length > 0 ? Math.max(...filtered.map((e) => e.score)) : 0;
  const avgScore =
    filtered.length > 0
      ? filtered.reduce((acc, e) => acc + e.score, 0) / filtered.length
      : 0;
  const uniquePhones = new Set(filtered.map((e) => e.phone).filter(Boolean)).size;

  const formatTime = (secs: number) => {
    const m = Math.floor((secs || 0) / 60);
    const s = (secs || 0) % 60;
    return `${m}m ${s < 10 ? '0' : ''}${s}s`;
  };

  const handleExportCsv = () => {
    const headers = ['Rank', 'Test ID', 'Name', 'Phone', 'Score', 'Correct', 'Wrong', 'Skipped', 'Time (sec)', 'Submitted At'];
    const rows = filtered.map((e, idx) => [
      idx + 1,
      `"${(e.testId || '').replace(/"/g, '""')}"`,
      `"${(e.name || '').replace(/"/g, '""')}"`,
      `"${(e.phone || '').replace(/"/g, '""')}"`,
      e.score.toFixed(2),
      e.correct,
      e.wrong,
      e.skipped,
      e.time,
      `"${e.ts ? new Date(e.ts).toLocaleString('en-IN') : ''}"`,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `paper-results-${testFilter === 'ALL' ? 'all' : testFilter}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-heading font-black text-slate-900 dark:text-white flex items-center gap-2.5">
            <Award className="w-6 h-6 text-amber-500" />
            <span>UPPCS Prelims 2026 GS-1 &amp; Paper Submissions</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            View student names, mobile numbers, scores, accuracy, and rankings from standalone HTML paper submissions.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fetchEntries}
            className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10">
          <div className="flex items-center justify-between text-slate-400 text-xs font-bold">
            <span>Total Attempts</span>
            <Users className="w-4 h-4 text-blue-500" />
          </div>
          <p className="text-2xl font-heading font-black text-slate-900 dark:text-white mt-1">
            {filtered.length}
          </p>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10">
          <div className="flex items-center justify-between text-slate-400 text-xs font-bold">
            <span>Unique Students</span>
            <Users className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="text-2xl font-heading font-black text-slate-900 dark:text-white mt-1">
            {uniquePhones}
          </p>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10">
          <div className="flex items-center justify-between text-slate-400 text-xs font-bold">
            <span>Top Score</span>
            <Trophy className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-2xl font-heading font-black text-amber-500 mt-1">
            {topScore.toFixed(2)}
          </p>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10">
          <div className="flex items-center justify-between text-slate-400 text-xs font-bold">
            <span>Average Score</span>
            <Clock className="w-4 h-4 text-indigo-500" />
          </div>
          <p className="text-2xl font-heading font-black text-slate-900 dark:text-white mt-1">
            {avgScore.toFixed(2)}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by student name or mobile number..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white outline-none focus:border-amber-500"
          />
        </div>
        {uniqueTests.length > 0 && (
          <select
            value={testFilter}
            onChange={(e) => setTestFilter(e.target.value)}
            className="px-4 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 text-xs font-bold text-slate-800 dark:text-white outline-none"
          >
            <option value="ALL">All Papers ({entries.length})</option>
            {uniqueTests.map((tId) => (
              <option key={tId} value={tId}>
                {tId}
              </option>
            ))}
          </select>
        )}
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-500 text-xs font-bold">
          {error}
        </div>
      )}

      {/* Results Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-2xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-white/10 text-[10px] font-black uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Rank</th>
                <th className="py-3 px-4">Student Name</th>
                <th className="py-3 px-4">Mobile</th>
                <th className="py-3 px-4">Paper</th>
                <th className="py-3 px-4">Score</th>
                <th className="py-3 px-4">Correct / Wrong / Skip</th>
                <th className="py-3 px-4">Time</th>
                <th className="py-3 px-4">Submitted</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/5">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-400 font-medium">
                    Loading submissions...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-400 font-medium">
                    No student submissions recorded yet.
                  </td>
                </tr>
              ) : (
                filtered.map((entry, idx) => (
                  <tr key={entry.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                    <td className="py-3 px-4 font-black text-amber-600 dark:text-amber-400">
                      #{idx + 1}
                    </td>
                    <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">
                      {entry.name || '—'}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700 dark:text-slate-300">
                      {entry.phone || '—'}
                    </td>
                    <td className="py-3 px-4 text-slate-500 font-medium">
                      {entry.testId}
                    </td>
                    <td className="py-3 px-4 font-black text-emerald-600 dark:text-emerald-400">
                      {entry.score.toFixed(2)} / 150
                    </td>
                    <td className="py-3 px-4">
                      <span className="text-emerald-600 font-bold">{entry.correct}</span>
                      {' / '}
                      <span className="text-rose-500 font-bold">{entry.wrong}</span>
                      {' / '}
                      <span className="text-slate-400">{entry.skipped}</span>
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                      {formatTime(entry.time)}
                    </td>
                    <td className="py-3 px-4 text-slate-500">
                      {entry.ts ? new Date(entry.ts).toLocaleString('en-IN') : '—'}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleDelete(entry.id)}
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer transition-colors"
                        title="Delete submission"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

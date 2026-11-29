'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { ShieldAlert, Wrench } from 'lucide-react';
import { db, type SiteSettings } from '@/services/db';
import { useAuthStore } from '@/stores/authStore';

export default function SitePolicyGuard() {
  const pathname = usePathname() || '/';
  const { user } = useAuthStore();
  const [settings, setSettings] = useState<SiteSettings | null>(null);

  useEffect(() => {
    let mounted = true;
    db.getSettings()
      .then((data) => {
        if (mounted && data) setSettings(data);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [pathname]);

  const ff = (settings?.featureFlags || {}) as Record<string, unknown>;
  const isAdminRoute = pathname.startsWith('/admin') || pathname.startsWith('/auth/login/admin');
  const isAdminUser = user?.role === 'admin' || user?.role === 'faculty' || user?.role === 'evaluator';

  const maintenanceMode = ff.maintenanceMode === true && !isAdminRoute && !isAdminUser;
  const disableContentCopy = ff.disableContentCopy !== false && !isAdminRoute && !isAdminUser;
  const securityRollWatermark = ff.securityRollWatermark !== false && pathname.startsWith('/student') && Boolean(user);

  // Enforce Anti-Copy & Right-Click Protection across non-admin pages
  useEffect(() => {
    if (!disableContentCopy) return;

    const isEditableTarget = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName.toLowerCase();
      return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable;
    };

    const handleContextMenu = (e: MouseEvent) => {
      if (!isEditableTarget(e.target)) {
        e.preventDefault();
      }
    };

    const handleCopyOrCut = (e: ClipboardEvent) => {
      if (!isEditableTarget(e.target)) {
        e.preventDefault();
      }
    };

    document.addEventListener('contextmenu', handleContextMenu);
    document.addEventListener('copy', handleCopyOrCut);
    document.addEventListener('cut', handleCopyOrCut);
    return () => {
      document.removeEventListener('contextmenu', handleContextMenu);
      document.removeEventListener('copy', handleCopyOrCut);
      document.removeEventListener('cut', handleCopyOrCut);
    };
  }, [disableContentCopy]);

  return (
    <>
      {/* Maintenance Mode Overlay */}
      {maintenanceMode && (
        <div className="fixed inset-0 z-[9999] bg-slate-950/95 backdrop-blur-md flex items-center justify-center p-6 text-white">
          <div className="max-w-md w-full bg-slate-900 border border-amber-500/30 rounded-3xl p-8 text-center space-y-5 shadow-2xl">
            <div className="w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center mx-auto">
              <Wrench className="w-8 h-8" />
            </div>
            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-amber-400 bg-amber-500/10 px-3 py-1 rounded-full border border-amber-500/20">
                <ShieldAlert className="w-3.5 h-3.5" /> Scheduled Maintenance
              </span>
              <h2 className="text-2xl font-heading font-black">Platform Under Maintenance</h2>
              <p className="text-xs text-slate-300 leading-relaxed">
                We are currently performing scheduled upgrades to improve your learning experience. Please check back shortly.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Subtle Dynamic Student Roll Watermark on Student Portal */}
      {securityRollWatermark && user && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[40] overflow-hidden select-none opacity-[0.04] flex flex-wrap items-center justify-around gap-16 rotate-[-22deg]"
        >
          {Array.from({ length: 12 }).map((_, i) => (
            <span key={i} className="text-xs font-mono font-black tracking-widest text-slate-900 dark:text-white whitespace-nowrap">
              {user.rollNumber ? `${user.rollNumber} • ` : ''}{user.fullName || user.email}
            </span>
          ))}
        </div>
      )}
    </>
  );
}

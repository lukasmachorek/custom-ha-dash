import type { ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import clsx from 'clsx';
import { useDashboard } from '../../store/useDashboard';

export interface DashboardShellProps {
  main: ReactNode;
  sidebar: ReactNode;
  topBar: ReactNode;
  modals?: ReactNode;
}

export function DashboardShell({ main, sidebar, topBar, modals }: DashboardShellProps) {
  const { toast } = useDashboard();

  return (
    <div className="relative min-h-screen bg-[#05080f] lg:h-screen lg:w-screen lg:overflow-hidden">
      {/* Full-bleed 3D Cockpit Canvas (100vw × 100vh on desktop, full-width stage on mobile) */}
      <main className="relative w-full min-h-[430px] sm:min-h-[540px] lg:fixed lg:inset-0 lg:h-screen lg:w-screen lg:min-h-0">
        {main}
      </main>

      {/* Floating Spatial Glass Top Bar (16–20px margin from viewport edges) */}
      <div className="pointer-events-none sticky top-0 z-30 px-3 pt-3 sm:px-4 sm:pt-4 lg:fixed lg:inset-x-5 lg:top-4 lg:p-0 xl:top-5">
        <div className="pointer-events-auto">{topBar}</div>
      </div>

      {/* Floating Right Spatial Sidebar on desktop / stacked cards on mobile */}
      <aside className="relative z-20 space-y-3 px-3 pb-8 pt-3 sm:space-y-3.5 sm:px-4 lg:fixed lg:bottom-5 lg:right-5 lg:top-[84px] lg:w-[372px] lg:overflow-y-auto lg:p-0 lg:pr-0.5 xl:top-[88px] xl:w-[396px]">
        {sidebar}
      </aside>

      {/* Modals Portal / Slot */}
      {modals}

      {/* Floating Bottom-Center Toast Notification */}
      {toast && (
        <div
          key={toast.id}
          role="status"
          aria-live="polite"
          className={clsx(
            'fixed bottom-5 left-1/2 z-50 animate-toast-in glass-popover rounded-2xl px-4 py-2.5 flex items-center gap-2.5 text-xs sm:text-sm font-medium max-w-[92vw] sm:max-w-md',
            toast.type === 'success' && 'border-emerald-400/35 text-emerald-100',
            toast.type === 'error' && 'border-rose-400/40 text-rose-100',
            toast.type === 'info' && 'border-sky-400/30 text-slate-100',
          )}
        >
          {toast.type === 'success' && (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          )}
          {toast.type === 'error' && <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />}
          {toast.type === 'info' && <Info className="h-4 w-4 shrink-0 text-sky-400" />}
          <span className="leading-snug">{toast.message}</span>
        </div>
      )}
    </div>
  );
}

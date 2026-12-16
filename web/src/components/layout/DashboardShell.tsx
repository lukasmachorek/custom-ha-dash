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
    <div className="min-h-screen lg:h-screen lg:overflow-hidden flex flex-col">
      {/* Top Navigation Bar */}
      <div className="shrink-0 z-30 px-3 pt-3 sm:px-4 sm:pt-3.5">{topBar}</div>

      {/* Responsive Desktop-First Workspace: 3D Floorplan Left + Scrollable Glass Sidebar Right */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-3 sm:gap-4 p-3 sm:p-4">
        <main className="flex-1 min-w-0 min-h-[420px] sm:min-h-[540px] lg:min-h-0 flex flex-col">
          {main}
        </main>

        <aside className="w-full lg:w-[380px] xl:w-[410px] shrink-0 lg:h-full lg:overflow-y-auto lg:pr-1 space-y-3 sm:space-y-3.5 pb-6 lg:pb-2">
          {sidebar}
        </aside>
      </div>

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

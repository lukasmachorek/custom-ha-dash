import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Home, Info, Loader2 } from 'lucide-react';
import clsx from 'clsx';
import { useDashboard } from './store/useDashboard';
import { LoginScreen } from './components/auth/LoginScreen';
import { TopBar } from './components/layout/TopBar';
import { DashboardShell } from './components/layout/DashboardShell';
import { CommandPaletteModal } from './components/layout/CommandPaletteModal';
import { AmbientKioskOverlay } from './components/layout/AmbientKioskOverlay';
import { FloorplanCanvas } from './components/floorplan/FloorplanCanvas';
import { FloorplanEditor } from './components/floorplan/FloorplanEditor';
import { QuickScenesWidget } from './components/widgets/QuickScenesWidget';
import { EnergyOverviewWidget } from './components/widgets/EnergyOverviewWidget';
import { RoomsWidget } from './components/widgets/RoomsWidget';
import { ClimateWeatherWidget } from './components/widgets/ClimateWeatherWidget';
import { MediaDevicesWidget } from './components/widgets/MediaDevicesWidget';
import { DiscoveryModal } from './components/widgets/DiscoveryModal';

export default function App() {
  const { authState, editMode, toast } = useDashboard();
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [kioskMode, setKioskMode] = useState(false);

  // Global Ctrl+K / Cmd+K shortcut for Command Palette
  useEffect(() => {
    if (authState !== 'authenticated') return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [authState]);

  // Automatically leave Kiosk mode if user enters Edit Mode
  useEffect(() => {
    if (editMode && kioskMode) {
      setKioskMode(false);
    }
  }, [editMode, kioskMode]);

  if (authState === 'loading') {
    return (
      <div className="min-h-screen w-full bg-[#05080f] flex flex-col items-center justify-center p-4">
        <div className="flex flex-col items-center gap-4 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400/20 via-slate-900/90 to-sky-400/20 border border-white/15 shadow-2xl animate-pulse">
            <Home className="h-7 w-7 text-amber-300" />
          </div>
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-slate-100">Domov</h2>
            <p className="text-sm text-slate-400 flex items-center justify-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin text-sky-400" />
              <span>Připojování k Home Dashboardu…</span>
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (authState === 'unauthenticated') {
    return <LoginScreen />;
  }

  if (kioskMode) {
    return (
      <div className="relative h-screen w-screen overflow-hidden bg-[#05080f]">
        <FloorplanCanvas kioskMode />
        <AmbientKioskOverlay active={kioskMode} onExit={() => setKioskMode(false)} />
        <CommandPaletteModal
          open={commandPaletteOpen}
          onClose={() => setCommandPaletteOpen(false)}
          onEnterKiosk={() => setKioskMode(true)}
        />
        <DiscoveryModal />

        {toast && (
          <div
            key={toast.id}
            role="status"
            aria-live="polite"
            className={clsx(
              'fixed top-5 right-5 z-50 animate-toast-in glass-popover rounded-2xl px-4 py-2.5 flex items-center gap-2.5 text-xs sm:text-sm font-medium max-w-[92vw] sm:max-w-md',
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

  return (
    <DashboardShell
      topBar={
        <TopBar
          onOpenCommandPalette={() => setCommandPaletteOpen(true)}
          onEnterKiosk={() => setKioskMode(true)}
        />
      }
      main={<FloorplanCanvas hasFloatingSidebar />}
      sidebar={
        editMode ? (
          <FloorplanEditor />
        ) : (
          <>
            <QuickScenesWidget />
            <EnergyOverviewWidget />
            <RoomsWidget />
            <ClimateWeatherWidget />
            <MediaDevicesWidget />
          </>
        )
      }
      modals={
        <>
          <DiscoveryModal />
          <CommandPaletteModal
            open={commandPaletteOpen}
            onClose={() => setCommandPaletteOpen(false)}
            onEnterKiosk={() => setKioskMode(true)}
          />
        </>
      }
    />
  );
}

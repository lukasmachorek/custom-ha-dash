import React from 'react';
import clsx from 'clsx';
import {
  Activity,
  Armchair,
  Heart,
  Home,
  LayoutGrid,
  SlidersHorizontal,
} from 'lucide-react';

export type DashboardTab = 'home' | 'rooms' | 'energy' | 'activity' | 'map' | 'settings';

export interface BottomDockProps {
  activeTab: DashboardTab;
  onSelectTab: (tab: DashboardTab) => void;
}

const DOCK_ITEMS: Array<{
  id: DashboardTab;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'home', label: 'Domov', icon: Home },
  { id: 'rooms', label: 'Místnosti & Scény', icon: Armchair },
  { id: 'energy', label: 'Energie & Telemetrie', icon: LayoutGrid },
  { id: 'activity', label: 'Aktivita', icon: Activity },
  { id: 'map', label: '3D Mapa & Kiosk', icon: Heart },
  { id: 'settings', label: 'Nastavení & Discovery', icon: SlidersHorizontal },
];

export const BottomDock: React.FC<BottomDockProps> = ({ activeTab, onSelectTab }) => {
  return (
    <nav
      aria-label="Hlavní navigace"
      className="fixed bottom-4 left-1/2 z-30 -translate-x-1/2"
    >
      <div className="glass-dock flex items-center gap-1.5 sm:gap-2 rounded-full px-2.5 py-2">
        {DOCK_ITEMS.map(({ id, label, icon: Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              id={`dock-tab-${id}`}
              aria-label={label}
              aria-current={isActive ? 'page' : undefined}
              title={label}
              onClick={() => onSelectTab(id)}
              className={clsx(
                'relative flex h-11 w-11 sm:h-12 sm:w-12 items-center justify-center rounded-full transition-all duration-200 cursor-pointer active:scale-95',
                isActive
                  ? 'orange-orb-active scale-105'
                  : 'border border-transparent text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-100',
              )}
            >
              <Icon className="h-[19px] w-[19px]" />
            </button>
          );
        })}
      </div>
    </nav>
  );
};

export default BottomDock;

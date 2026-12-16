import React, { useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import {
  Activity,
  Command,
  CornerDownLeft,
  Crosshair,
  Lightbulb,
  MapPin,
  Maximize2,
  Moon,
  PencilRuler,
  Play,
  Power,
  Radar,
  Search,
  Sparkles,
  Sun,
  Thermometer,
  Tv,
  X,
} from 'lucide-react';
import {
  getEntityFriendlyName,
  type FloorplanPin,
  type HaEntityState,
} from '@home-dashboard/shared';
import { useDashboard } from '../../store/useDashboard';

export interface CommandPaletteModalProps {
  open: boolean;
  onClose: () => void;
  onEnterKiosk: () => void;
}

type PaletteItemKind = 'action' | 'entity';

interface PaletteItem {
  id: string;
  kind: PaletteItemKind;
  title: string;
  subtitle: string;
  searchText: string;
  badge?: string;
  badgeTone?: 'amber' | 'sky' | 'emerald' | 'slate';
  icon: React.ReactNode;
  pin?: FloorplanPin;
  entity?: HaEntityState;
  execute: () => void;
}

const SEARCHABLE_DOMAINS = new Set([
  'light',
  'switch',
  'scene',
  'script',
  'climate',
  'media_player',
  'sensor',
]);

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function getDomainRank(domain: string): number {
  switch (domain) {
    case 'scene':
      return 0;
    case 'light':
      return 1;
    case 'switch':
      return 2;
    case 'script':
      return 3;
    case 'media_player':
      return 4;
    case 'climate':
      return 5;
    case 'sensor':
      return 6;
    default:
      return 7;
  }
}

function getEntityIcon(entity: HaEntityState): React.ReactNode {
  switch (entity.domain) {
    case 'light':
      return <Lightbulb className="h-4 w-4" />;
    case 'switch':
      return <Power className="h-4 w-4" />;
    case 'scene':
      return <Sparkles className="h-4 w-4" />;
    case 'script':
      return <Play className="h-4 w-4" />;
    case 'climate':
      return <Thermometer className="h-4 w-4" />;
    case 'media_player':
      return <Tv className="h-4 w-4" />;
    default:
      return <Activity className="h-4 w-4" />;
  }
}

function getEntityBadge(entity: HaEntityState): {
  label: string;
  tone: 'amber' | 'sky' | 'emerald' | 'slate';
} {
  if (entity.domain === 'light') {
    if (entity.state === 'on') {
      const pct =
        typeof entity.attributes.brightness === 'number'
          ? ` ${Math.round((entity.attributes.brightness / 255) * 100)}%`
          : '';
      return { label: `Zapnuto${pct}`, tone: 'amber' };
    }
    return { label: 'Zhasnuto', tone: 'slate' };
  }
  if (entity.domain === 'switch') {
    return entity.state === 'on'
      ? { label: 'Zapnuto', tone: 'emerald' }
      : { label: 'Vypnuto', tone: 'slate' };
  }
  if (entity.domain === 'scene') {
    return { label: 'Spustit scénu', tone: 'sky' };
  }
  if (entity.domain === 'script') {
    return { label: 'Spustit skript', tone: 'sky' };
  }
  if (entity.domain === 'media_player') {
    if (entity.state === 'playing') return { label: 'Přehrává', tone: 'sky' };
    if (entity.state === 'paused') return { label: 'Pozastaveno', tone: 'amber' };
    return { label: entity.state === 'off' ? 'Vypnuto' : 'Připraveno', tone: 'slate' };
  }
  if (entity.domain === 'climate') {
    const temp = entity.attributes.current_temperature ?? entity.attributes.temperature;
    return {
      label: typeof temp === 'number' ? `${temp.toFixed(1)} °C` : entity.state,
      tone: entity.state === 'off' ? 'slate' : 'amber',
    };
  }
  const unit = entity.attributes.unit_of_measurement;
  return {
    label: unit ? `${entity.state} ${unit}` : entity.state,
    tone: 'slate',
  };
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  open,
  onClose,
  onEnterKiosk,
}) => {
  const {
    areas,
    config,
    entities,
    entityList,
    callService,
    toggleEntity,
    setThemeMode,
    enterEditMode,
    setSelectedPinId,
    setDiscoveryOpen,
    showToast,
  } = useDashboard();

  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  // Reset search & focus input on open
  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  const areaNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const area of areas) {
      map.set(area.area_id, area.name);
    }
    return map;
  }, [areas]);

  const pinByEntityId = useMemo(() => {
    const map = new Map<string, FloorplanPin>();
    for (const pin of config.pins) {
      map.set(pin.entityId, pin);
    }
    return map;
  }, [config.pins]);

  const activeLightsCount = useMemo(
    () => entityList.filter((e) => e.domain === 'light' && e.state === 'on').length,
    [entityList],
  );

  // Build quick system actions + searchable HA entities
  const allItems = useMemo<PaletteItem[]>(() => {
    const turnOffAllLights = () => {
      if (entities['script.vse_zhasnout']) {
        void callService({
          domain: 'script',
          service: 'turn_on',
          target: { entity_id: 'script.vse_zhasnout' },
        });
      } else {
        const activeIds = entityList
          .filter((e) => e.domain === 'light' && e.state === 'on')
          .map((e) => e.entity_id);
        if (activeIds.length > 0) {
          void callService({
            domain: 'light',
            service: 'turn_off',
            target: { entity_id: activeIds },
          });
        }
      }
      showToast('Všechna světla byla zhasnuta', 'success');
      onClose();
    };

    const systemActions: PaletteItem[] = [
      {
        id: 'action:night',
        kind: 'action',
        title: 'Přepnout na Noční režim',
        subtitle: 'Tmavý 3D render bytu se zvýrazněným glow efektem světel',
        searchText: normalizeText('Prepnout na Nocni rezim noc tma night theme'),
        badge: 'Vzhled',
        badgeTone: 'sky',
        icon: <Moon className="h-4 w-4 text-sky-300" />,
        execute: () => {
          void setThemeMode('night');
          onClose();
        },
      },
      {
        id: 'action:day',
        kind: 'action',
        title: 'Přepnout na Denní režim',
        subtitle: 'Světlý denní 3D render bytu',
        searchText: normalizeText('Prepnout na Denni rezim den svetlo day theme'),
        badge: 'Vzhled',
        badgeTone: 'amber',
        icon: <Sun className="h-4 w-4 text-amber-300" />,
        execute: () => {
          void setThemeMode('day');
          onClose();
        },
      },
      {
        id: 'action:lights-off',
        kind: 'action',
        title: 'Zhasnout všechna světla',
        subtitle:
          activeLightsCount > 0
            ? `Aktuálně svítí ${activeLightsCount} ${activeLightsCount === 1 ? 'světlo' : activeLightsCount < 5 ? 'světla' : 'světel'}`
            : 'Všechna světla jsou momentálně zhasnutá',
        searchText: normalizeText('Zhasnout vsechna svetla vypnout tma all off'),
        badge: activeLightsCount > 0 ? `${activeLightsCount} zap.` : 'Akce',
        badgeTone: activeLightsCount > 0 ? 'amber' : 'slate',
        icon: <Power className="h-4 w-4 text-amber-300" />,
        execute: turnOffAllLights,
      },
      {
        id: 'action:kiosk',
        kind: 'action',
        title: 'Spustit Nástěnný Kiosk režim',
        subtitle: 'Celá obrazovka s 3D mapou, digitálními hodinami a rychlými scénami',
        searchText: normalizeText('Spustit Nasteny Kiosk rezim ambient tablet fullscreen'),
        badge: 'Kiosk',
        badgeTone: 'sky',
        icon: <Maximize2 className="h-4 w-4 text-sky-300" />,
        execute: () => {
          onClose();
          onEnterKiosk();
        },
      },
      {
        id: 'action:editor',
        kind: 'action',
        title: 'Otevřít Editor 3D mapy',
        subtitle: 'Přidávat a přesouvat piny zařízení přímo na půdorysu',
        searchText: normalizeText('Otevrit Editor 3D mapy upravit mapu piny edit mode'),
        badge: 'Editor',
        badgeTone: 'sky',
        icon: <PencilRuler className="h-4 w-4 text-sky-300" />,
        execute: () => {
          enterEditMode();
          onClose();
        },
      },
      {
        id: 'action:discovery',
        kind: 'action',
        title: 'Otevřít HA Discovery',
        subtitle: 'Kompletní přehled a JSON export všech entit z Home Assistanta',
        searchText: normalizeText('Otevrit HA Discovery entity export home assistant'),
        badge: 'Systém',
        badgeTone: 'slate',
        icon: <Radar className="h-4 w-4 text-slate-300" />,
        execute: () => {
          setDiscoveryOpen(true);
          onClose();
        },
      },
    ];

    const entityItems: PaletteItem[] = entityList
      .filter((entity) => SEARCHABLE_DOMAINS.has(entity.domain))
      .sort((a, b) => {
        const rankDiff = getDomainRank(a.domain) - getDomainRank(b.domain);
        if (rankDiff !== 0) return rankDiff;
        return getEntityFriendlyName(a).localeCompare(getEntityFriendlyName(b), 'cs');
      })
      .map((entity) => {
        const friendly = getEntityFriendlyName(entity);
        const areaName = entity.area_id ? areaNameById.get(entity.area_id) : undefined;
        const pin = pinByEntityId.get(entity.entity_id);
        const badge = getEntityBadge(entity);

        const execute = () => {
          if (entity.domain === 'light' || entity.domain === 'switch') {
            void toggleEntity(entity.entity_id);
          } else if (entity.domain === 'scene') {
            void callService({
              domain: 'scene',
              service: 'turn_on',
              target: { entity_id: entity.entity_id },
            });
            showToast(`Spuštěna scéna: ${friendly}`, 'success');
          } else if (entity.domain === 'script') {
            void callService({
              domain: 'script',
              service: 'turn_on',
              target: { entity_id: entity.entity_id },
            });
            showToast(`Spuštěn skript: ${friendly}`, 'success');
          } else if (entity.domain === 'media_player') {
            void callService({
              domain: 'media_player',
              service: 'media_play_pause',
              target: { entity_id: entity.entity_id },
            });
          } else if (pin) {
            setSelectedPinId(pin.id);
            showToast(`Vybráno na mapě: ${friendly}`, 'info');
          } else {
            showToast(`${friendly}: ${badge.label}`, 'info');
          }
          onClose();
        };

        return {
          id: `entity:${entity.entity_id}`,
          kind: 'entity',
          title: friendly,
          subtitle: areaName ? `${areaName} • ${entity.entity_id}` : entity.entity_id,
          searchText: normalizeText(
            `${friendly} ${entity.entity_id} ${areaName ?? ''} ${pin?.label ?? ''} ${entity.domain}`,
          ),
          badge: badge.label,
          badgeTone: badge.tone,
          icon: getEntityIcon(entity),
          pin,
          entity,
          execute,
        };
      });

    return [...systemActions, ...entityItems];
  }, [
    activeLightsCount,
    areaNameById,
    callService,
    enterEditMode,
    entities,
    entityList,
    onClose,
    onEnterKiosk,
    pinByEntityId,
    setDiscoveryOpen,
    setSelectedPinId,
    setThemeMode,
    showToast,
    toggleEntity,
  ]);

  const filteredItems = useMemo(() => {
    const trimmed = normalizeText(query.trim());
    if (!trimmed) {
      // Show all system actions + first 24 entities for snappy browsing
      return allItems.slice(0, 30);
    }
    const tokens = trimmed.split(/\s+/).filter(Boolean);
    return allItems
      .filter((item) => tokens.every((token) => item.searchText.includes(token)))
      .slice(0, 40);
  }, [allItems, query]);

  // Clamp activeIndex whenever filtered results change
  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  // Keep active row scrolled into view
  useEffect(() => {
    if (!open) return;
    const container = listRef.current;
    if (!container) return;
    const activeEl = container.querySelector<HTMLElement>(`[data-palette-index="${activeIndex}"]`);
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open]);

  // Keyboard navigation
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) =>
          filteredItems.length === 0 ? 0 : (prev + 1) % filteredItems.length,
        );
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          filteredItems.length === 0
            ? 0
            : (prev - 1 + filteredItems.length) % filteredItems.length,
        );
        return;
      }
      if (e.key === 'Enter') {
        const target = filteredItems[activeIndex];
        if (target) {
          e.preventDefault();
          target.execute();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, filteredItems, onClose, open]);

  if (!open) return null;

  const actionItems = filteredItems.filter((item) => item.kind === 'action');
  const entityItems = filteredItems.filter((item) => item.kind === 'entity');

  const handleFindOnMap = (e: React.MouseEvent, pin: FloorplanPin, title: string) => {
    e.stopPropagation();
    setSelectedPinId(pin.id);
    showToast(`Pin vybrán na mapě: ${title}`, 'info');
    onClose();
  };

  const renderRow = (item: PaletteItem, globalIndex: number) => {
    const isActive = globalIndex === activeIndex;
    const badgeClass =
      item.badgeTone === 'amber'
        ? 'border-amber-400/35 bg-amber-500/15 text-amber-200'
        : item.badgeTone === 'emerald'
          ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
          : item.badgeTone === 'sky'
            ? 'border-sky-400/35 bg-sky-500/15 text-sky-200'
            : 'border-slate-400/20 bg-slate-800/75 text-slate-300';

    return (
      <div
        key={item.id}
        data-palette-index={globalIndex}
        role="option"
        aria-selected={isActive}
        onMouseEnter={() => setActiveIndex(globalIndex)}
        onClick={item.execute}
        className={clsx(
          'flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 py-2.5 transition-colors',
          isActive
            ? 'border-sky-400/45 bg-sky-500/14 text-slate-50'
            : 'border-transparent bg-transparent text-slate-200 hover:bg-slate-800/45',
        )}
      >
        <div className="flex min-w-0 items-center gap-3">
          <div
            className={clsx(
              'flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border',
              isActive
                ? 'border-sky-400/40 bg-sky-500/20 text-sky-200'
                : 'border-slate-400/15 bg-slate-900/75 text-slate-400',
            )}
          >
            {item.icon}
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-medium text-slate-100">{item.title}</div>
            <div className="truncate text-[11px] text-slate-400">{item.subtitle}</div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {item.pin && (
            <button
              type="button"
              onClick={(e) => handleFindOnMap(e, item.pin!, item.title)}
              title="Najít na 3D mapě"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-400/20 bg-slate-900/80 px-2 py-1 text-[11px] font-medium text-slate-300 transition-colors hover:border-sky-400/55 hover:bg-sky-500/15 hover:text-sky-200"
            >
              <Crosshair className="h-3 w-3" />
              <span className="hidden sm:inline">Najít na mapě</span>
            </button>
          )}
          {item.badge && (
            <span
              className={clsx(
                'rounded-full border px-2 py-0.5 font-mono text-[10px] font-medium',
                badgeClass,
              )}
            >
              {item.badge}
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 px-4 pt-[10vh] backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Rychlá příkazová paleta"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="glass-popover flex w-full max-w-2xl flex-col overflow-hidden rounded-2xl border-slate-400/25 shadow-2xl"
      >
        {/* Search header */}
        <div className="flex items-center gap-3 border-b border-slate-400/15 px-4 py-3.5">
          <Search className="h-4.5 w-4.5 shrink-0 text-sky-400" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Hledej světlo, zásuvku, scénu, místnost nebo příkaz…"
            aria-label="Hledat příkazy a zařízení"
            className="w-full bg-transparent text-sm text-slate-100 placeholder-slate-500 outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Vymazat dotaz"
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-800/70 hover:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="hidden rounded-lg border border-slate-400/20 bg-slate-900/75 px-2 py-0.5 font-mono text-[10px] text-slate-400 hover:text-slate-200 sm:inline-block"
          >
            ESC
          </button>
        </div>

        {/* Results list */}
        <div
          ref={listRef}
          role="listbox"
          className="max-h-[60vh] overflow-y-auto p-2.5"
        >
          {filteredItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <MapPin className="h-7 w-7 text-slate-600" />
              <p className="mt-2 text-sm font-medium text-slate-300">
                Nic nebylo nalezeno pro „{query}“
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                Zkus název místnosti, světla, scény nebo systémového příkazu.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {actionItems.length > 0 && (
                <div>
                  <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Rychlé akce
                  </div>
                  <div className="space-y-0.5">
                    {actionItems.map((item) => {
                      const idx = filteredItems.indexOf(item);
                      return renderRow(item, idx);
                    })}
                  </div>
                </div>
              )}

              {entityItems.length > 0 && (
                <div>
                  <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Zařízení a scény ({entityItems.length})
                  </div>
                  <div className="space-y-0.5">
                    {entityItems.map((item) => {
                      const idx = filteredItems.indexOf(item);
                      return renderRow(item, idx);
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer keyboard legend */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-400/12 bg-slate-950/60 px-4 py-2 text-[11px] text-slate-400">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-slate-500/30 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                ↑↓
              </kbd>
              <span>Pohyb</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="inline-flex items-center rounded border border-slate-500/30 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                <CornerDownLeft className="h-2.5 w-2.5" />
              </kbd>
              <span>Spustit / přepnout</span>
            </span>
          </div>
          <span className="inline-flex items-center gap-1 font-mono text-[10px] text-slate-500">
            <Command className="h-3 w-3" />
            <span>Ctrl+K / ⌘K</span>
          </span>
        </div>
      </div>
    </div>
  );
};

export default CommandPaletteModal;

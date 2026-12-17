import React, { useMemo } from 'react';
import clsx from 'clsx';
import { Maximize2, Palette, Power, SlidersHorizontal, Sun, Wand2 } from 'lucide-react';
import { useDashboard } from '../../store/useDashboard';

export interface AllLightsBulbTileProps {
  onOpenRooms: () => void;
  onOpenCommandPalette: () => void;
  onExpand?: () => void;
}

/**
 * Bottom-right iconic GlassHome "All Lights" card featuring the hanging matte-black socket
 * and glowing neon-orange Edison filament bulb artwork (/bulb-orange.jpg).
 */
export const AllLightsBulbTile: React.FC<AllLightsBulbTileProps> = ({
  onOpenRooms,
  onOpenCommandPalette,
  onExpand,
}) => {
  const { entityList, entities, resolvedTheme, setThemeMode, callService, showToast } =
    useDashboard();

  const { lights, activeLights, availableLights } = useMemo(() => {
    const all = entityList.filter((e) => e.domain === 'light');
    return {
      lights: all,
      activeLights: all.filter((l) => l.state === 'on'),
      availableLights: all.filter((l) => l.state !== 'unavailable'),
    };
  }, [entityList]);

  const anyOn = activeLights.length > 0;
  const openLightsModal = onExpand ?? onOpenRooms;

  const handleToggleAll = () => {
    if (anyOn) {
      if (entities['script.vse_zhasnout']) {
        void callService({
          domain: 'script',
          service: 'turn_on',
          target: { entity_id: 'script.vse_zhasnout' },
        });
      } else {
        void callService({
          domain: 'light',
          service: 'turn_off',
          target: { entity_id: activeLights.map((l) => l.entity_id) },
        });
      }
      showToast('Všechna světla byla zhasnuta', 'success');
    } else if (availableLights.length > 0) {
      void callService({
        domain: 'light',
        service: 'turn_on',
        target: { entity_id: availableLights.map((l) => l.entity_id) },
      });
      showToast('Všechna dostupná světla rozsvícena', 'success');
    } else {
      showToast('Žádná dostupná světla k rozsvícení', 'info');
    }
  };

  const handleSetWarmAmbient = () => {
    const targets = (anyOn ? activeLights : availableLights).map((l) => l.entity_id);
    if (targets.length === 0) return;
    void callService({
      domain: 'light',
      service: 'turn_on',
      target: { entity_id: targets },
      serviceData: { brightness_pct: 60 },
    });
    showToast('Nastaven večerní jas 60 %', 'success');
  };

  return (
    <section
      aria-label="Všechna světla"
      className="glass-card group relative flex min-h-[260px] flex-col justify-between overflow-hidden rounded-[28px] p-5"
    >
      {/* Full-bleed studio hanging matte-black & glowing orange filament bulb */}
      <img
        src="/bulb-orange.jpg"
        alt=""
        aria-hidden="true"
        draggable={false}
        onClick={handleToggleAll}
        className={clsx(
          'absolute inset-0 h-full w-full cursor-pointer object-cover object-center transition-all duration-700 ease-out select-none',
          anyOn
            ? 'brightness-100 saturate-125 scale-[1.02]'
            : 'brightness-[0.38] saturate-[0.22] scale-100 hover:brightness-[0.52]',
        )}
      />

      {/* Subtle top & bottom readability vignettes */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/55 via-transparent to-black/75"
      />

      {/* Warm bloom when ON */}
      {anyOn && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-700"
          style={{
            background:
              'radial-gradient(circle at 50% 60%, rgba(255, 107, 26, 0.22) 0%, transparent 62%)',
          }}
        />
      )}

      {/* Header: Clickable Title + Maximize2 + Power Button */}
      <div className="relative z-10 flex items-start justify-between gap-2">
        <button
          type="button"
          onClick={openLightsModal}
          className="min-w-0 text-left transition-opacity hover:opacity-85 cursor-pointer"
          title="Otevřít správu všech světel"
        >
          <div className="text-[11px] font-medium text-zinc-400">
            Světla · <span className="telemetry-num">{activeLights.length}/{lights.length}</span>
          </div>
          <h2 className="text-base font-bold tracking-tight text-zinc-50">Všechna světla</h2>
        </button>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            aria-label="Otevřít správu všech světel na celou obrazovku"
            title="Detailní správa světel"
            onClick={openLightsModal}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-black/40 text-zinc-300 backdrop-blur-md transition-all hover:border-white/30 hover:text-white cursor-pointer active:scale-95"
          >
            <Maximize2 className="h-4 w-4" />
          </button>

          <button
            type="button"
            aria-label={anyOn ? 'Zhasnout všechna světla' : 'Rozsvítit všechna světla'}
            onClick={handleToggleAll}
            className={clsx(
              'flex h-9 w-9 shrink-0 items-center justify-center rounded-full border backdrop-blur-md transition-all cursor-pointer active:scale-95',
              anyOn
                ? 'orange-orb-active'
                : 'border-white/15 bg-black/40 text-zinc-300 hover:border-white/30 hover:text-white',
            )}
          >
            <Power className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Bottom 4 Minimalist Action Icons */}
      <div className="relative z-10 flex items-center justify-around pt-2">
        <button
          type="button"
          title="Otevřít správu všech světel"
          aria-label="Otevřít správu všech světel"
          onClick={openLightsModal}
          className="flex h-8 w-10 items-center justify-center rounded-xl text-zinc-300/85 transition-colors hover:bg-white/12 hover:text-white cursor-pointer"
        >
          <SlidersHorizontal className="h-4 w-4" />
        </button>

        <button
          type="button"
          title="Večerní jas 60 %"
          aria-label="Nastavit jas světel na 60 procent"
          onClick={handleSetWarmAmbient}
          className="flex h-8 w-10 items-center justify-center rounded-xl text-zinc-300/85 transition-colors hover:bg-white/12 hover:text-[#ff9b54] cursor-pointer"
        >
          <Sun className="h-4 w-4" />
        </button>

        <button
          type="button"
          title="Hledat světla a scény (Ctrl+K)"
          aria-label="Otevřít příkazovou paletu"
          onClick={onOpenCommandPalette}
          className="flex h-8 w-10 items-center justify-center rounded-xl text-zinc-300/85 transition-colors hover:bg-white/12 hover:text-white cursor-pointer"
        >
          <Palette className="h-4 w-4" />
        </button>

        <button
          type="button"
          title={resolvedTheme === 'night' ? 'Přepnout na denní režim' : 'Přepnout na noční režim'}
          aria-label="Přepnout denní a noční scénu"
          onClick={() => void setThemeMode(resolvedTheme === 'night' ? 'day' : 'night')}
          className="flex h-8 w-10 items-center justify-center rounded-xl text-zinc-300/85 transition-colors hover:bg-white/12 hover:text-[#ff9b54] cursor-pointer"
        >
          <Wand2 className="h-4 w-4" />
        </button>
      </div>
    </section>
  );
};

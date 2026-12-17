import { useMemo, useState } from 'react';
import {
  Check,
  Film,
  Gamepad2,
  LightbulbOff,
  Moon,
  Play,
  Sparkles,
  Sun,
  Sunset,
  Zap,
} from 'lucide-react';
import { getEntityFriendlyName, type HaEntityState } from '@home-dashboard/shared';
import { useDashboard } from '../../store/useDashboard';

function getSceneIcon(entity: HaEntityState) {
  const haystack = `${entity.entity_id} ${entity.attributes.friendly_name ?? ''}`.toLowerCase();
  if (haystack.includes('noc') || haystack.includes('sleep') || haystack.includes('dobrou')) {
    return Moon;
  }
  if (haystack.includes('gaming') || haystack.includes('batcave') || haystack.includes('hra')) {
    return Gamepad2;
  }
  if (haystack.includes('film') || haystack.includes('kino') || haystack.includes('movie')) {
    return Film;
  }
  if (haystack.includes('vecer') || haystack.includes('pohoda') || haystack.includes('relax')) {
    return Sunset;
  }
  if (haystack.includes('rano') || haystack.includes('den') || haystack.includes('morning')) {
    return Sun;
  }
  if (entity.domain === 'script') {
    return Play;
  }
  return Sparkles;
}

/**
 * Returns a concise, meaningful action hint instead of a redundant "Scéna" label.
 * Returns null for unrecognized custom scenes so tiles stay ultra-compact and clean.
 */
function getSceneActionHint(entity: HaEntityState): string | null {
  const attrDesc =
    typeof entity.attributes.description === 'string'
      ? entity.attributes.description.trim()
      : '';
  if (attrDesc) return attrDesc;

  const haystack = `${entity.entity_id} ${entity.attributes.friendly_name ?? ''}`.toLowerCase();
  if (haystack.includes('dobrou') || haystack.includes('noc') || haystack.includes('sleep')) {
    return 'Zhasne byt • Klid';
  }
  if (haystack.includes('film') || haystack.includes('kino') || haystack.includes('movie')) {
    return 'Obývák 20 % • TV';
  }
  if (haystack.includes('gaming') || haystack.includes('batcave')) {
    return 'Batcave LED • PC';
  }
  if (haystack.includes('vecer') || haystack.includes('pohoda') || haystack.includes('relax')) {
    return 'Teplá bílá • 60 %';
  }
  if (haystack.includes('rano') || haystack.includes('morning')) {
    return 'Denní bílá • 85 %';
  }
  return null;
}

function formatLightCountCz(count: number): string {
  if (count === 1) return '1 světlo';
  if (count >= 2 && count <= 4) return `${count} světla`;
  return `${count} světel`;
}

export function QuickScenesWidget() {
  const { entityList, config, callService, showToast } = useDashboard();
  const [triggeredId, setTriggeredId] = useState<string | null>(null);
  const [turningAllOff, setTurningAllOff] = useState(false);

  const { scenes, scripts, lights, activeLights, allOffScript } = useMemo(() => {
    const favSet = new Set(config.favoriteScenes ?? []);
    const sceneList: HaEntityState[] = [];
    const scriptList: HaEntityState[] = [];
    const lightList: HaEntityState[] = [];
    let foundAllOffScript: HaEntityState | null = null;

    for (const entity of entityList) {
      if (entity.domain === 'scene') {
        sceneList.push(entity);
      } else if (entity.domain === 'script') {
        if (entity.entity_id === 'script.vse_zhasnout') {
          foundAllOffScript = entity;
        } else {
          scriptList.push(entity);
        }
      } else if (entity.domain === 'light') {
        lightList.push(entity);
      }
    }

    const sortByFavAndName = (a: HaEntityState, b: HaEntityState) => {
      const aFav = favSet.has(a.entity_id) ? 0 : 1;
      const bFav = favSet.has(b.entity_id) ? 0 : 1;
      if (aFav !== bFav) return aFav - bFav;
      return getEntityFriendlyName(a).localeCompare(getEntityFriendlyName(b), 'cs');
    };

    sceneList.sort(sortByFavAndName);
    scriptList.sort(sortByFavAndName);

    return {
      scenes: sceneList,
      scripts: scriptList,
      lights: lightList,
      activeLights: lightList.filter((l) => l.state === 'on'),
      allOffScript: foundAllOffScript,
    };
  }, [entityList, config.favoriteScenes]);

  const sceneItems = [...scenes, ...scripts];

  if (sceneItems.length === 0 && lights.length === 0 && !allOffScript) {
    return null;
  }

  const handleTriggerScene = async (entity: HaEntityState) => {
    const label = getEntityFriendlyName(entity);
    setTriggeredId(entity.entity_id);
    window.setTimeout(() => {
      setTriggeredId((prev) => (prev === entity.entity_id ? null : prev));
    }, 1300);

    try {
      await callService({
        domain: entity.domain,
        service: 'turn_on',
        target: { entity_id: entity.entity_id },
      });
      showToast(
        entity.domain === 'script'
          ? `Skript „${label}“ spuštěn`
          : `Scéna „${label}“ aktivována`,
        'success',
      );
    } catch {
      // callService already handles error toast
    }
  };

  const handleTurnAllOff = async () => {
    if (turningAllOff) return;
    if (!allOffScript && activeLights.length === 0) return;

    setTurningAllOff(true);
    try {
      if (allOffScript) {
        await callService({
          domain: 'script',
          service: 'turn_on',
          target: { entity_id: allOffScript.entity_id },
        });
      } else {
        await callService({
          domain: 'light',
          service: 'turn_off',
          target: { entity_id: activeLights.map((l) => l.entity_id) },
        });
      }
      showToast('Všechna světla byla zhasnuta', 'success');
    } catch {
      // handled in store
    } finally {
      window.setTimeout(() => setTurningAllOff(false), 600);
    }
  };

  const hasActiveLights = activeLights.length > 0;

  return (
    <section className="glass-card rounded-2xl p-4" aria-label="Rychlé scény a akce">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/15 text-amber-300 ring-1 ring-amber-400/25">
            <Zap className="h-3.5 w-3.5" />
          </div>
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-300">
            Rychlé scény
          </h2>
        </div>

        {lights.length > 0 && (
          <span
            className={`telemetry-num inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
              hasActiveLights
                ? 'bg-amber-500/15 text-amber-200 ring-1 ring-amber-400/30'
                : 'bg-slate-900/70 text-slate-400 ring-1 ring-white/10'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                hasActiveLights
                  ? 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.9)]'
                  : 'bg-slate-500'
              }`}
            />
            {hasActiveLights ? `${formatLightCountCz(activeLights.length)} svítí` : 'Vše zhasnuto'}
          </span>
        )}
      </div>

      {/* Master action button: Zhasnout vše */}
      {(lights.length > 0 || allOffScript) && (
        <button
          type="button"
          onClick={handleTurnAllOff}
          disabled={!hasActiveLights && !allOffScript}
          className={`group flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left transition-all duration-200 ${
            sceneItems.length > 0 ? 'mb-2.5' : ''
          } ${
            hasActiveLights
              ? 'cursor-pointer border border-amber-400/30 bg-gradient-to-r from-amber-500/18 via-amber-500/10 to-slate-900/50 text-amber-100 shadow-[0_0_24px_-10px_rgba(245,158,11,0.6)] hover:border-amber-400/50 hover:from-amber-500/25 hover:via-amber-500/15 active:scale-[0.985]'
              : 'cursor-default border border-white/8 bg-slate-950/45 text-slate-500'
          }`}
        >
          <span className="flex items-center gap-2.5">
            <span
              className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                hasActiveLights
                  ? 'bg-amber-500/20 text-amber-300 group-hover:bg-amber-500/30'
                  : 'bg-slate-900/80 text-slate-500'
              }`}
            >
              <LightbulbOff
                className={`h-4 w-4 transition-transform duration-300 ${
                  turningAllOff ? 'scale-90 opacity-70' : 'group-hover:scale-105'
                }`}
              />
            </span>
            <span className="flex flex-col">
              <span className="text-sm font-semibold leading-tight">Zhasnout vše</span>
              <span className="text-[11px] text-slate-400">
                {hasActiveLights
                  ? `Vypne ${formatLightCountCz(activeLights.length)} v bytě`
                  : 'Žádná světla teď nesvítí'}
              </span>
            </span>
          </span>

          <span
            className={`telemetry-num rounded-lg px-2 py-1 text-xs font-semibold ${
              hasActiveLights
                ? 'bg-amber-400/15 text-amber-200 ring-1 ring-amber-400/30'
                : 'bg-slate-900/70 text-slate-500'
            }`}
          >
            {activeLights.length}/{lights.length}
          </span>
        </button>
      )}

      {/* Compact luminous scene & script tiles without redundant "Scéna" label */}
      {sceneItems.length > 0 && (
        <div className="grid grid-cols-2 gap-2">
          {sceneItems.map((entity) => {
            const Icon = getSceneIcon(entity);
            const name = getEntityFriendlyName(entity);
            const actionHint = getSceneActionHint(entity);
            const isTriggered = triggeredId === entity.entity_id;

            return (
              <button
                key={entity.entity_id}
                type="button"
                onClick={() => handleTriggerScene(entity)}
                className={`group relative flex items-center gap-2.5 overflow-hidden rounded-xl border px-3 py-2 text-left transition-all duration-200 cursor-pointer active:scale-[0.97] ${
                  isTriggered
                    ? 'border-sky-400/50 bg-sky-500/15 text-sky-50 shadow-[0_0_20px_-6px_rgba(56,189,248,0.65)]'
                    : 'border-white/10 bg-slate-950/45 text-slate-200 hover:border-white/25 hover:bg-white/[0.06] hover:text-white hover:shadow-[0_0_20px_-10px_rgba(255,255,255,0.3)]'
                }`}
              >
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
                    isTriggered
                      ? 'bg-sky-400/25 text-sky-200'
                      : 'bg-white/[0.05] text-amber-300/85 group-hover:bg-amber-400/15 group-hover:text-amber-200'
                  }`}
                >
                  {isTriggered ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Icon className="h-3.5 w-3.5" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-semibold leading-tight">{name}</span>
                  {(isTriggered || actionHint) && (
                    <span
                      className={`mt-0.5 block truncate text-[10px] leading-tight ${
                        isTriggered ? 'text-sky-300' : 'text-slate-400/90'
                      }`}
                    >
                      {isTriggered ? 'Aktivní' : actionHint}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

export default QuickScenesWidget;

import { useMemo, useState } from 'react';
import {
  Check,
  Clapperboard,
  Coffee,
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

function formatLightCountCz(count: number): string {
  if (count === 1) return '1 světlo';
  if (count >= 2 && count <= 4) return `${count} světla`;
  return `${count} světel`;
}

function getSceneIcon(entity: HaEntityState) {
  const haystack = `${entity.entity_id} ${entity.attributes.friendly_name ?? ''}`.toLowerCase();
  if (/noc|sleep|dobrou|spani|bed/.test(haystack)) return Moon;
  if (/film|kino|movie|tv|cinema/.test(haystack)) return Clapperboard;
  if (/gaming|hra|batcave|game|pc/.test(haystack)) return Gamepad2;
  if (/vecer|pohoda|relax|sunset|chill|evening/.test(haystack)) return Sunset;
  if (/rano|morning|kafe|kava|coffee|budik/.test(haystack)) return Coffee;
  if (/den|day|slunce|bright|prace|work/.test(haystack)) return Sun;
  if (entity.domain === 'script') return Play;
  return Sparkles;
}

export function QuickScenesWidget() {
  const { entities, entityList, config, callService, showToast } = useDashboard();
  const [triggeredId, setTriggeredId] = useState<string | null>(null);
  const [turningAllOff, setTurningAllOff] = useState(false);

  const { lights, activeLights, sceneItems, allOffScript } = useMemo(() => {
    const allLights: HaEntityState[] = [];
    const scenesAndScripts: HaEntityState[] = [];

    for (const entity of entityList) {
      if (entity.domain === 'light') {
        allLights.push(entity);
      } else if (entity.domain === 'scene' || entity.domain === 'script') {
        if (entity.entity_id !== 'script.vse_zhasnout') {
          scenesAndScripts.push(entity);
        }
      }
    }

    const favorites = new Set(config.favoriteScenes ?? []);
    scenesAndScripts.sort((a, b) => {
      const aFav = favorites.has(a.entity_id) ? 0 : 1;
      const bFav = favorites.has(b.entity_id) ? 0 : 1;
      if (aFav !== bFav) return aFav - bFav;
      if (a.domain !== b.domain) return a.domain === 'scene' ? -1 : 1;
      return getEntityFriendlyName(a).localeCompare(getEntityFriendlyName(b), 'cs');
    });

    return {
      lights: allLights,
      activeLights: allLights.filter((l) => l.state === 'on'),
      sceneItems: scenesAndScripts,
      allOffScript: entities['script.vse_zhasnout'] ?? null,
    };
  }, [entities, entityList, config.favoriteScenes]);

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
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400 ring-1 ring-amber-400/20">
            <Zap className="h-3.5 w-3.5" />
          </div>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Rychlé scény
          </h2>
        </div>

        {lights.length > 0 && (
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium tabular-nums transition-colors ${
              hasActiveLights
                ? 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-400/25'
                : 'bg-slate-800/70 text-slate-400 ring-1 ring-slate-700/60'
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
          className={`group mb-3 flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left transition-all duration-200 ${
            hasActiveLights
              ? 'cursor-pointer border border-amber-400/30 bg-gradient-to-r from-amber-500/18 via-amber-500/10 to-slate-900/60 text-amber-100 shadow-[0_0_20px_-8px_rgba(245,158,11,0.55)] hover:border-amber-400/50 hover:from-amber-500/25 hover:via-amber-500/15 active:scale-[0.99]'
              : 'cursor-default border border-slate-800/80 bg-slate-900/50 text-slate-500'
          }`}
        >
          <span className="flex items-center gap-2.5">
            <span
              className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                hasActiveLights
                  ? 'bg-amber-500/20 text-amber-300 group-hover:bg-amber-500/30'
                  : 'bg-slate-800/70 text-slate-500'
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
            className={`rounded-lg px-2 py-1 font-mono text-xs font-semibold tabular-nums ${
              hasActiveLights
                ? 'bg-amber-400/15 text-amber-300 ring-1 ring-amber-400/30'
                : 'bg-slate-800/60 text-slate-500'
            }`}
          >
            {activeLights.length}/{lights.length}
          </span>
        </button>
      )}

      {/* Scene & script chips */}
      {sceneItems.length > 0 && (
        <div className="grid grid-cols-2 gap-2">
          {sceneItems.map((entity) => {
            const Icon = getSceneIcon(entity);
            const name = getEntityFriendlyName(entity);
            const isTriggered = triggeredId === entity.entity_id;

            return (
              <button
                key={entity.entity_id}
                type="button"
                onClick={() => handleTriggerScene(entity)}
                className={`group relative flex items-center gap-2.5 overflow-hidden rounded-xl border px-3 py-2.5 text-left transition-all duration-200 active:scale-[0.98] ${
                  isTriggered
                    ? 'border-sky-400/50 bg-sky-500/15 text-sky-100 shadow-[0_0_18px_-6px_rgba(56,189,248,0.65)]'
                    : 'border-slate-700/50 bg-slate-900/55 text-slate-200 hover:border-amber-400/35 hover:bg-slate-800/75 hover:text-white'
                }`}
              >
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
                    isTriggered
                      ? 'bg-sky-400/25 text-sky-300'
                      : 'bg-slate-800/80 text-amber-300/85 group-hover:bg-amber-500/15 group-hover:text-amber-300'
                  }`}
                >
                  {isTriggered ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Icon className="h-3.5 w-3.5" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-medium leading-tight">{name}</span>
                  <span className="block text-[10px] text-slate-400">
                    {isTriggered
                      ? 'Aktivní'
                      : entity.domain === 'script'
                        ? 'Skript'
                        : 'Scéna'}
                  </span>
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

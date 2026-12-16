import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Box,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Layers,
  Loader2,
  Radar,
  RefreshCw,
  Search,
  Server,
  X,
} from 'lucide-react';
import {
  getEntityFriendlyName,
  getLightCapabilities,
  type HaDiscoverySummary,
  type HaEntityState,
} from '@home-dashboard/shared';
import { api } from '../../api/client';
import { useDashboard } from '../../store/useDashboard';

function getStateBadgeClass(entity: HaEntityState): string {
  const s = entity.state.toLowerCase();
  if (s === 'on' || s === 'playing' || s === 'home') {
    return 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/25';
  }
  if (s === 'heating') {
    return 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-400/25';
  }
  if (s === 'unavailable' || s === 'unknown') {
    return 'bg-rose-500/15 text-rose-300 ring-1 ring-rose-400/25';
  }
  if (s === 'off' || s === 'idle' || s === 'paused' || s === 'standby') {
    return 'bg-slate-800/80 text-slate-400 ring-1 ring-slate-700/60';
  }
  return 'bg-sky-500/12 text-sky-300 ring-1 ring-sky-400/20';
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function DiscoveryModal() {
  const { areas, devices, entityList, status, discoveryOpen, setDiscoveryOpen, showToast } =
    useDashboard();
  const [remoteDiscovery, setRemoteDiscovery] = useState<HaDiscoverySummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [selectedDomain, setSelectedDomain] = useState<string>('all');
  const [expandedAreas, setExpandedAreas] = useState<Set<string>>(() => new Set());
  const [copied, setCopied] = useState(false);

  const liveDiscovery = useMemo<HaDiscoverySummary>(() => {
    const domainCounts: Record<string, number> = {};
    const byArea = new Map<string, HaEntityState[]>();
    const unassigned: HaEntityState[] = [];

    for (const entity of entityList) {
      domainCounts[entity.domain] = (domainCounts[entity.domain] ?? 0) + 1;
      if (entity.area_id) {
        const list = byArea.get(entity.area_id) ?? [];
        list.push(entity);
        byArea.set(entity.area_id, list);
      } else {
        unassigned.push(entity);
      }
    }

    const areaSummaries = areas
      .map((area) => {
        const entities = (byArea.get(area.area_id) ?? [])
          .slice()
          .sort((a, b) => a.entity_id.localeCompare(b.entity_id));
        const domains: Record<string, number> = {};
        for (const e of entities) {
          domains[e.domain] = (domains[e.domain] ?? 0) + 1;
        }
        return {
          area,
          entityCount: entities.length,
          domains,
          entities,
        };
      })
      .filter((a) => a.entityCount > 0)
      .sort((a, b) => a.area.name.localeCompare(b.area.name, 'cs'));

    return {
      connected: Boolean(status?.connected),
      demoMode: Boolean(status?.demoMode),
      haUrl: status?.haUrl ?? '',
      totalEntities: entityList.length,
      totalAreas: areas.length,
      totalDevices: devices.length,
      domainCounts,
      areas: areaSummaries,
      unassignedEntities: unassigned.slice().sort((a, b) => a.entity_id.localeCompare(b.entity_id)),
      generatedAt: status?.lastSyncAt ?? new Date().toISOString(),
    };
  }, [areas, devices, entityList, status]);

  const discovery = remoteDiscovery ?? liveDiscovery;

  const expandInitialAreas = useCallback((summary: HaDiscoverySummary) => {
    const initialExpanded = new Set<string>();
    for (const areaSummary of summary.areas.slice(0, 2)) {
      initialExpanded.add(areaSummary.area.area_id);
    }
    if (summary.areas.length === 0 && summary.unassignedEntities.length > 0) {
      initialExpanded.add('__unassigned__');
    }
    setExpandedAreas(initialExpanded);
  }, []);

  const loadDiscovery = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getDiscovery();
      setRemoteDiscovery(data);
      expandInitialAreas(data);
    } catch {
      // Fall back silently to live store discovery snapshot
      setRemoteDiscovery(null);
      expandInitialAreas(liveDiscovery);
    } finally {
      setLoading(false);
    }
  }, [expandInitialAreas, liveDiscovery]);

  useEffect(() => {
    if (!discoveryOpen) return;
    expandInitialAreas(remoteDiscovery ?? liveDiscovery);
    void loadDiscovery();
  }, [discoveryOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!discoveryOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDiscoveryOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [discoveryOpen, setDiscoveryOpen]);

  const sortedDomains = useMemo(() => {
    if (!discovery) return [] as Array<[string, number]>;
    return Object.entries(discovery.domainCounts).sort((a, b) => {
      if (b[1] !== a[1]) return b[1] - a[1];
      return a[0].localeCompare(b[0]);
    });
  }, [discovery]);

  const filteredGroups = useMemo(() => {
    if (!discovery) return [];
    const q = search.trim().toLowerCase();

    const matchesEntity = (entity: HaEntityState, areaName: string) => {
      if (selectedDomain !== 'all' && entity.domain !== selectedDomain) return false;
      if (!q) return true;
      const friendly = getEntityFriendlyName(entity).toLowerCase();
      return (
        entity.entity_id.toLowerCase().includes(q) ||
        friendly.includes(q) ||
        entity.state.toLowerCase().includes(q) ||
        areaName.toLowerCase().includes(q)
      );
    };

    const groups: Array<{ id: string; name: string; entities: HaEntityState[] }> = [];

    for (const areaSummary of discovery.areas) {
      const matched = areaSummary.entities.filter((e) =>
        matchesEntity(e, areaSummary.area.name),
      );
      if (matched.length > 0) {
        groups.push({
          id: areaSummary.area.area_id,
          name: areaSummary.area.name,
          entities: matched,
        });
      }
    }

    const matchedUnassigned = discovery.unassignedEntities.filter((e) =>
      matchesEntity(e, 'Bez místnosti'),
    );
    if (matchedUnassigned.length > 0) {
      groups.push({
        id: '__unassigned__',
        name: 'Bez místnosti',
        entities: matchedUnassigned,
      });
    }

    return groups;
  }, [discovery, search, selectedDomain]);

  if (!discoveryOpen) {
    return null;
  }

  const isFiltering = search.trim().length > 0 || selectedDomain !== 'all';

  const toggleArea = (id: string) => {
    setExpandedAreas((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCopyJson = async () => {
    if (!discovery) return;
    const json = JSON.stringify(discovery, null, 2);
    const ok = await copyTextToClipboard(json);
    if (ok) {
      setCopied(true);
      showToast('JSON export zkopírován do schránky', 'success');
      window.setTimeout(() => setCopied(false), 1800);
    } else {
      showToast('Nepodařilo se zkopírovat JSON do schránky', 'error');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="discovery-modal-title"
      onClick={() => setDiscoveryOpen(false)}
    >
      <div
        className="glass-popover flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/15 text-sky-300 ring-1 ring-sky-400/25">
              <Radar className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="discovery-modal-title"
                className="text-base font-semibold tracking-tight text-white"
              >
                Home Assistant Discovery
              </h2>
              <p className="text-xs text-slate-400">
                Přehled všech nalezených oblastí, zařízení a entit v domácnosti
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyJson}
              disabled={!discovery}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-200 transition-all hover:border-amber-400/55 hover:bg-amber-500/25 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Zkopírováno' : 'Kopírovat JSON export'}
            </button>

            <button
              type="button"
              onClick={() => void loadDiscovery()}
              disabled={loading}
              aria-label="Obnovit discovery"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/70 bg-slate-900/75 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-slate-600 hover:bg-slate-800 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Obnovit
            </button>

            <button
              type="button"
              onClick={() => setDiscoveryOpen(false)}
              aria-label="Zavřít okno"
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-800 bg-slate-900/70 text-slate-400 transition-colors hover:border-slate-700 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {loading && !discovery && (
            <div className="flex flex-col items-center justify-center py-16 text-slate-400">
              <Loader2 className="mb-3 h-7 w-7 animate-spin text-sky-400" />
              <p className="text-sm">Načítám registry z Home Assistantu…</p>
            </div>
          )}

          {error && (
            <div className="mb-4 flex items-center gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {discovery && (
            <>
              {/* Connection summary cards */}
              <div className="mb-4 grid grid-cols-1 gap-2.5 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-800/85 bg-slate-900/60 p-3 sm:col-span-1">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                    <Server className="h-3.5 w-3.5 text-sky-400" />
                    Připojení
                  </div>
                  <div className="mt-1.5 flex items-center gap-1.5">
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        discovery.demoMode
                          ? 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.8)]'
                          : discovery.connected
                            ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]'
                            : 'bg-rose-400'
                      }`}
                    />
                    <span className="truncate text-xs font-semibold text-white">
                      {discovery.demoMode
                        ? 'Demo režim'
                        : discovery.connected
                          ? 'Živé HA připojení'
                          : 'Odpojeno'}
                    </span>
                  </div>
                  <div
                    className="mt-0.5 truncate font-mono text-[10px] text-slate-400"
                    title={discovery.haUrl}
                  >
                    {discovery.demoMode ? 'Simulovaný byt' : discovery.haUrl}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800/85 bg-slate-900/60 p-3">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                    <Layers className="h-3.5 w-3.5 text-amber-400" />
                    Místnosti (Areas)
                  </div>
                  <div className="mt-1 font-mono text-xl font-bold text-white tabular-nums">
                    {discovery.totalAreas}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800/85 bg-slate-900/60 p-3">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                    <Box className="h-3.5 w-3.5 text-cyan-400" />
                    Zařízení (Devices)
                  </div>
                  <div className="mt-1 font-mono text-xl font-bold text-white tabular-nums">
                    {discovery.totalDevices}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800/85 bg-slate-900/60 p-3">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                    <Radar className="h-3.5 w-3.5 text-emerald-400" />
                    Entity celkem
                  </div>
                  <div className="mt-1 font-mono text-xl font-bold text-white tabular-nums">
                    {discovery.totalEntities}
                  </div>
                </div>
              </div>

              {/* Domain breakdown pills */}
              {sortedDomains.length > 0 && (
                <div className="mb-4 flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedDomain('all')}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      selectedDomain === 'all'
                        ? 'bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/40'
                        : 'bg-slate-900/70 text-slate-400 ring-1 ring-slate-800 hover:text-slate-200'
                    }`}
                  >
                    Vše ({discovery.totalEntities})
                  </button>
                  {sortedDomains.map(([domain, count]) => (
                    <button
                      key={domain}
                      type="button"
                      onClick={() =>
                        setSelectedDomain((prev) => (prev === domain ? 'all' : domain))
                      }
                      className={`rounded-full px-2.5 py-1 font-mono text-[11px] transition-colors tabular-nums ${
                        selectedDomain === domain
                          ? 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/40'
                          : 'bg-slate-900/70 text-slate-300 ring-1 ring-slate-800 hover:border-slate-700 hover:bg-slate-800/80'
                      }`}
                    >
                      {domain}: <span className="font-semibold">{count}</span>
                    </button>
                  ))}
                </div>
              )}

              {/* Search & domain filter bar */}
              <div className="mb-4 flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Hledat podle entity_id, názvu, stavu nebo místnosti…"
                    className="w-full rounded-xl border border-slate-700/70 bg-slate-900/75 py-2 pr-8 pl-9 text-xs text-slate-100 placeholder-slate-500 outline-none transition-colors focus:border-sky-400/60"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch('')}
                      aria-label="Vymazat hledání"
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <select
                  value={selectedDomain}
                  onChange={(e) => setSelectedDomain(e.target.value)}
                  aria-label="Filtrovat podle domény"
                  className="rounded-xl border border-slate-700/70 bg-slate-900/85 px-3 py-2 text-xs text-slate-100 outline-none transition-colors focus:border-sky-400/60"
                >
                  <option value="all">Všechny domény ({discovery.totalEntities})</option>
                  {sortedDomains.map(([domain, count]) => (
                    <option key={domain} value={domain}>
                      {domain} ({count})
                    </option>
                  ))}
                </select>
              </div>

              {/* Grouped accordion list */}
              {filteredGroups.length === 0 ? (
                <div className="rounded-xl border border-slate-800/80 bg-slate-900/40 py-10 text-center text-xs text-slate-400">
                  Žádné entity neodpovídají zadanému filtru.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredGroups.map((group) => {
                    const isOpen = isFiltering || expandedAreas.has(group.id);
                    return (
                      <div
                        key={group.id}
                        className="overflow-hidden rounded-xl border border-slate-800/85 bg-slate-900/50"
                      >
                        <button
                          type="button"
                          onClick={() => toggleArea(group.id)}
                          aria-expanded={isOpen}
                          className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left transition-colors hover:bg-slate-800/50"
                        >
                          <span className="flex items-center gap-2">
                            {isOpen ? (
                              <ChevronDown className="h-4 w-4 text-slate-400" />
                            ) : (
                              <ChevronRight className="h-4 w-4 text-slate-500" />
                            )}
                            <span className="text-sm font-semibold text-slate-100">
                              {group.name}
                            </span>
                          </span>
                          <span className="rounded-full bg-slate-800/90 px-2 py-0.5 font-mono text-[11px] text-slate-300 tabular-nums">
                            {group.entities.length}
                          </span>
                        </button>

                        {isOpen && (
                          <div className="divide-y divide-slate-800/70 border-t border-slate-800/80 bg-slate-950/45">
                            {group.entities.map((entity) => {
                              const caps =
                                entity.domain === 'light'
                                  ? entity.capabilities ?? getLightCapabilities(entity.attributes)
                                  : null;
                              const unit = entity.attributes.unit_of_measurement;
                              const stateLabel = unit
                                ? `${entity.state} ${unit}`
                                : entity.state;

                              return (
                                <div
                                  key={entity.entity_id}
                                  className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 text-xs hover:bg-slate-900/45"
                                >
                                  <div className="min-w-0 flex-1">
                                    <div className="truncate font-medium text-slate-100">
                                      {getEntityFriendlyName(entity)}
                                    </div>
                                    <div className="truncate font-mono text-[11px] text-slate-400">
                                      {entity.entity_id}
                                    </div>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {caps?.supportsColor && (
                                      <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300 ring-1 ring-amber-400/25">
                                        RGB
                                      </span>
                                    )}
                                    {caps?.supportsColorTemp && (
                                      <span className="rounded-md bg-orange-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-orange-200 ring-1 ring-orange-400/25">
                                        Kelvin
                                      </span>
                                    )}
                                    {caps?.supportsBrightness && (
                                      <span className="rounded-md bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300 ring-1 ring-sky-400/25">
                                        Jas
                                      </span>
                                    )}
                                    <span
                                      className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums ${getStateBadgeClass(entity)}`}
                                    >
                                      {stateLabel}
                                    </span>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer timestamp */}
        {discovery && (
          <div className="flex items-center justify-between border-t border-slate-800/80 px-5 py-2.5 text-[11px] text-slate-500">
            <span>
              Vygenerováno:{' '}
              {new Date(discovery.generatedAt).toLocaleTimeString('cs-CZ', {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              })}
            </span>
            <span>ESC nebo klik mimo zavře přehled</span>
          </div>
        )}
      </div>
    </div>
  );
}

export default DiscoveryModal;

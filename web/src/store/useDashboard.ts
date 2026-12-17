import {
  Fragment,
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  getEntityDomain,
  type BootstrapResponse,
  type DashboardConfig,
  type FloorplanThemeMode,
  type HaArea,
  type HaDevice,
  type HaEntityState,
  type HaServiceCallRequest,
  type HaStatusPayload,
} from '@home-dashboard/shared';
import { ApiError, api, onUnauthorized } from '../api/client';
import { useHomeSocket } from '../api/useHomeSocket';

export interface DashboardContextValue {
  authState: 'loading' | 'unauthenticated' | 'authenticated';
  demoMode: boolean;
  requiresSetup: boolean;
  wsConnected: boolean;
  status: HaStatusPayload | null;
  areas: HaArea[];
  devices: HaDevice[];
  entities: Record<string, HaEntityState>;
  entityList: HaEntityState[];
  config: DashboardConfig;
  draftConfig: DashboardConfig | null;
  editMode: boolean;
  savingConfig: boolean;
  resolvedTheme: 'day' | 'night';
  selectedPinId: string | null;
  discoveryOpen: boolean;
  toast: { id: number; message: string; type: 'info' | 'success' | 'error' } | null;

  login: (password: string) => Promise<void>;
  logout: () => Promise<void>;
  callService: (req: HaServiceCallRequest, optimistic?: Partial<HaEntityState>) => Promise<void>;
  toggleEntity: (entityId: string) => Promise<void>;
  setThemeMode: (mode: FloorplanThemeMode) => Promise<void>;
  enterEditMode: () => void;
  cancelEditMode: () => void;
  updateDraftConfig: (updater: (prev: DashboardConfig) => DashboardConfig) => void;
  saveDraftConfig: () => Promise<void>;
  setSelectedPinId: (pinId: string | null) => void;
  setDiscoveryOpen: (open: boolean) => void;
  showToast: (message: string, type?: 'info' | 'success' | 'error') => void;
}

const DEFAULT_CONFIG: DashboardConfig = {
  version: 1,
  themeMode: 'auto',
  showRoomLabels: true,
  showPowerBadges: true,
  klipperUrl: 'http://10.0.1.102',
  favoriteScenes: [],
  hiddenAreas: [],
  pins: [],
  updatedAt: new Date(0).toISOString(),
};

const DashboardContext = createContext<DashboardContextValue | null>(null);

function cloneConfig(config: DashboardConfig): DashboardConfig {
  return {
    ...config,
    favoriteScenes: [...config.favoriteScenes],
    hiddenAreas: [...config.hiddenAreas],
    pins: config.pins.map((pin) => ({ ...pin })),
  };
}

function extractTargetEntityIds(req: HaServiceCallRequest): string[] {
  const ids = new Set<string>();
  const add = (value: unknown) => {
    if (typeof value === 'string' && value.length > 0) {
      ids.add(value);
    } else if (Array.isArray(value)) {
      for (const item of value) {
        if (typeof item === 'string' && item.length > 0) {
          ids.add(item);
        }
      }
    }
  };
  add(req.target?.entity_id);
  add(req.serviceData?.entity_id);
  return Array.from(ids);
}

function DashboardProviderInner({ children }: { children: ReactNode }) {
  const [authState, setAuthState] = useState<'loading' | 'unauthenticated' | 'authenticated'>('loading');
  const [demoMode, setDemoMode] = useState(false);
  const [requiresSetup, setRequiresSetup] = useState(false);
  const [status, setStatus] = useState<HaStatusPayload | null>(null);
  const [areas, setAreas] = useState<HaArea[]>([]);
  const [devices, setDevices] = useState<HaDevice[]>([]);
  const [entities, setEntities] = useState<Record<string, HaEntityState>>({});
  const [config, setConfig] = useState<DashboardConfig>(DEFAULT_CONFIG);
  const [draftConfig, setDraftConfig] = useState<DashboardConfig | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const [discoveryOpen, setDiscoveryOpen] = useState(false);
  const [toast, setToast] = useState<{
    id: number;
    message: string;
    type: 'info' | 'success' | 'error';
  } | null>(null);

  const entitiesRef = useRef(entities);
  entitiesRef.current = entities;

  const configRef = useRef(config);
  configRef.current = config;

  const draftConfigRef = useRef(draftConfig);
  draftConfigRef.current = draftConfig;

  const editModeRef = useRef(editMode);
  editModeRef.current = editMode;

  const toastIdRef = useRef(0);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((message: string, type: 'info' | 'success' | 'error' = 'info') => {
    toastIdRef.current += 1;
    const id = toastIdRef.current;
    setToast({ id, message, type });

    if (toastTimerRef.current !== null) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => {
      setToast((current) => (current?.id === id ? null : current));
      toastTimerRef.current = null;
    }, 3800);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const resetSessionState = useCallback(() => {
    setAuthState('unauthenticated');
    setEditMode(false);
    setDraftConfig(null);
    setSelectedPinId(null);
    setDiscoveryOpen(false);
    setStatus(null);
    setAreas([]);
    setDevices([]);
    setEntities({});
  }, []);

  const applyBootstrap = useCallback((data: BootstrapResponse) => {
    const nextEntities: Record<string, HaEntityState> = {};
    for (const entity of data.entities) {
      nextEntities[entity.entity_id] = entity;
    }
    setStatus(data.status);
    setDemoMode(data.status.demoMode);
    setAreas(data.areas);
    setDevices(data.devices);
    setEntities(nextEntities);
    setConfig(data.config);
  }, []);

  const loadBootstrap = useCallback(async () => {
    const data = await api.getBootstrap();
    applyBootstrap(data);
  }, [applyBootstrap]);

  // Listen for 401 unauthorized responses anywhere in the API layer
  useEffect(() => {
    return onUnauthorized(() => {
      resetSessionState();
      showToast('Relace vypršela. Přihlas se prosím znovu.', 'info');
    });
  }, [resetSessionState, showToast]);

  // Initial auth check + bootstrap
  useEffect(() => {
    let active = true;

    async function init() {
      try {
        const me = await api.authMe();
        if (!active) return;

        setDemoMode(me.demoMode);
        setRequiresSetup(Boolean(me.requiresSetup));

        if (me.authenticated) {
          await loadBootstrap();
          if (!active) return;
          setAuthState('authenticated');
        } else {
          setAuthState('unauthenticated');
        }
      } catch (err) {
        if (!active) return;
        setAuthState('unauthenticated');
        if (err instanceof ApiError && err.status !== 401) {
          showToast(err.message, 'error');
        }
      }
    }

    void init();

    return () => {
      active = false;
    };
  }, [loadBootstrap, showToast]);

  // Real-time Home Assistant updates over /ws/v1
  const { wsConnected, sendWsMessage } = useHomeSocket({
    enabled: authState === 'authenticated',
    onSnapshot: applyBootstrap,
    onEntityUpdated: useCallback((entity: HaEntityState) => {
      setEntities((prev) => ({
        ...prev,
        [entity.entity_id]: entity,
      }));
    }, []),
    onEntitiesRemoved: useCallback((entityIds: string[]) => {
      if (entityIds.length === 0) return;
      setEntities((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const id of entityIds) {
          if (id in next) {
            delete next[id];
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }, []),
    onHaStatus: useCallback((nextStatus: HaStatusPayload) => {
      setStatus(nextStatus);
      setDemoMode(nextStatus.demoMode);
    }, []),
    onConfigUpdated: useCallback((nextConfig: DashboardConfig) => {
      setConfig(nextConfig);
    }, []),
    onUnauthorized: useCallback(() => {
      resetSessionState();
    }, [resetSessionState]),
  });

  const login = useCallback(
    async (password: string) => {
      await api.login(password);
      await loadBootstrap();
      setRequiresSetup(false);
      setAuthState('authenticated');
      showToast('Přihlášení proběhlo úspěšně', 'success');
    },
    [loadBootstrap, showToast],
  );

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // Clear client session even if network call fails
    }
    resetSessionState();
    showToast('Odhlášení dokončeno', 'info');
  }, [resetSessionState, showToast]);

  const callService = useCallback(
    async (req: HaServiceCallRequest, optimistic?: Partial<HaEntityState>) => {
      const targetIds = optimistic ? extractTargetEntityIds(req) : [];
      const previousSnapshots = new Map<string, HaEntityState>();

      if (optimistic && targetIds.length > 0) {
        const current = entitiesRef.current;
        for (const id of targetIds) {
          if (current[id]) {
            previousSnapshots.set(id, current[id]);
          }
        }

        if (previousSnapshots.size > 0) {
          setEntities((prev) => {
            const next = { ...prev };
            for (const id of targetIds) {
              const existing = prev[id];
              if (!existing) continue;
              next[id] = {
                ...existing,
                ...optimistic,
                attributes: optimistic.attributes
                  ? { ...existing.attributes, ...optimistic.attributes }
                  : existing.attributes,
                last_updated: optimistic.last_updated ?? new Date().toISOString(),
              };
            }
            return next;
          });
        }
      }

      if (sendWsMessage({ type: 'call_service', payload: req })) {
        return;
      }

      try {
        await api.callService(req);
      } catch (err) {
        if (previousSnapshots.size > 0) {
          setEntities((prev) => {
            const next = { ...prev };
            for (const [id, snapshot] of previousSnapshots.entries()) {
              next[id] = snapshot;
            }
            return next;
          });
        }
        const message =
          err instanceof ApiError
            ? err.message
            : 'Nepodařilo se odeslat příkaz do Home Assistanta.';
        showToast(message, 'error');
      }
    },
    [sendWsMessage, showToast],
  );

  const toggleEntity = useCallback(
    async (entityId: string) => {
      const entity = entitiesRef.current[entityId];
      if (!entity) return;

      const domain = entity.domain || getEntityDomain(entityId);
      const isOn = entity.state === 'on';

      if (domain === 'light' || domain === 'switch' || domain === 'fan' || domain === 'input_boolean') {
        const service = isOn ? 'turn_off' : 'turn_on';
        const nextState = isOn ? 'off' : 'on';
        await callService(
          {
            domain,
            service,
            target: { entity_id: entityId },
          },
          {
            state: nextState,
            last_changed: new Date().toISOString(),
            last_updated: new Date().toISOString(),
          },
        );
        return;
      }

      if (domain === 'scene' || domain === 'script') {
        await callService({
          domain,
          service: 'turn_on',
          target: { entity_id: entityId },
        });
        return;
      }

      if (domain === 'media_player') {
        const isPlaying = entity.state === 'playing';
        const isPaused = entity.state === 'paused';
        if (isPlaying || isPaused) {
          await callService(
            {
              domain: 'media_player',
              service: 'media_play_pause',
              target: { entity_id: entityId },
            },
            { state: isPlaying ? 'paused' : 'playing' },
          );
        } else {
          await callService(
            {
              domain: 'media_player',
              service: entity.state === 'off' ? 'turn_on' : 'turn_off',
              target: { entity_id: entityId },
            },
            { state: entity.state === 'off' ? 'idle' : 'off' },
          );
        }
        return;
      }

      await callService({
        domain,
        service: 'toggle',
        target: { entity_id: entityId },
      });
    },
    [callService],
  );

  const setThemeMode = useCallback(
    async (mode: FloorplanThemeMode) => {
      const previousConfig = configRef.current;
      if (previousConfig.themeMode === mode && (!editModeRef.current || draftConfigRef.current?.themeMode === mode)) {
        return;
      }

      const now = new Date().toISOString();
      const updatedConfig: DashboardConfig = {
        ...previousConfig,
        themeMode: mode,
        updatedAt: now,
      };

      setConfig(updatedConfig);
      if (editModeRef.current) {
        setDraftConfig((prev) => (prev ? { ...prev, themeMode: mode, updatedAt: now } : prev));
      }

      if (sendWsMessage({ type: 'save_config', payload: updatedConfig })) {
        return;
      }

      try {
        const res = await api.saveConfig(updatedConfig);
        setConfig(res.config);
      } catch {
        // Keep local theme preview active if HTTP save fails
      }
    },
    [sendWsMessage],
  );

  const enterEditMode = useCallback(() => {
    setDraftConfig(cloneConfig(configRef.current));
    setEditMode(true);
    setSelectedPinId(null);
  }, []);

  const cancelEditMode = useCallback(() => {
    setEditMode(false);
    setDraftConfig(null);
    setSelectedPinId(null);
  }, []);

  const updateDraftConfig = useCallback((updater: (prev: DashboardConfig) => DashboardConfig) => {
    setDraftConfig((prev) => updater(prev ?? cloneConfig(configRef.current)));
  }, []);

  const saveDraftConfig = useCallback(async () => {
    const currentDraft = draftConfigRef.current;
    if (!currentDraft) {
      setEditMode(false);
      return;
    }

    setSavingConfig(true);
    try {
      const toSave: DashboardConfig = {
        ...currentDraft,
        updatedAt: new Date().toISOString(),
      };
      if (sendWsMessage({ type: 'save_config', payload: toSave })) {
        setConfig(toSave);
        setDraftConfig(null);
        setEditMode(false);
        setSelectedPinId(null);
        showToast('Rozmístění mapy bylo uloženo', 'success');
        return;
      }

      const res = await api.saveConfig(toSave);
      setConfig(res.config);
      setDraftConfig(null);
      setEditMode(false);
      setSelectedPinId(null);
      showToast('Rozmístění mapy bylo uloženo', 'success');
    } catch (err) {
      const message =
        err instanceof ApiError ? err.message : 'Nepodařilo se uložit konfiguraci mapy.';
      showToast(message, 'error');
    } finally {
      setSavingConfig(false);
    }
  }, [sendWsMessage, showToast]);

  const entityList = useMemo(() => Object.values(entities), [entities]);

  const activeThemeMode = (editMode && draftConfig ? draftConfig : config).themeMode;
  const sunState = entities['sun.sun']?.state;
  const resolvedTheme: 'day' | 'night' = useMemo(() => {
    if (activeThemeMode === 'day') return 'day';
    if (activeThemeMode === 'night') return 'night';
    return sunState === 'above_horizon' ? 'day' : 'night';
  }, [activeThemeMode, sunState]);

  const value = useMemo<DashboardContextValue>(
    () => ({
      authState,
      demoMode,
      requiresSetup,
      wsConnected,
      status,
      areas,
      devices,
      entities,
      entityList,
      config,
      draftConfig,
      editMode,
      savingConfig,
      resolvedTheme,
      selectedPinId,
      discoveryOpen,
      toast,
      login,
      logout,
      callService,
      toggleEntity,
      setThemeMode,
      enterEditMode,
      cancelEditMode,
      updateDraftConfig,
      saveDraftConfig,
      setSelectedPinId,
      setDiscoveryOpen,
      showToast,
    }),
    [
      authState,
      demoMode,
      requiresSetup,
      wsConnected,
      status,
      areas,
      devices,
      entities,
      entityList,
      config,
      draftConfig,
      editMode,
      savingConfig,
      resolvedTheme,
      selectedPinId,
      discoveryOpen,
      toast,
      login,
      logout,
      callService,
      toggleEntity,
      setThemeMode,
      enterEditMode,
      cancelEditMode,
      updateDraftConfig,
      saveDraftConfig,
      showToast,
    ],
  );

  return createElement(DashboardContext.Provider, { value }, children);
}

export function DashboardProvider({ children }: { children: ReactNode }) {
  const existing = useContext(DashboardContext);
  if (existing) {
    return createElement(Fragment, null, children);
  }
  return createElement(DashboardProviderInner, null, children);
}

export function useDashboard(): DashboardContextValue {
  const ctx = useContext(DashboardContext);
  if (!ctx) {
    throw new Error('useDashboard must be used within a DashboardProvider');
  }
  return ctx;
}

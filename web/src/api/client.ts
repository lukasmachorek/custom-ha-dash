import type {
  AuthMeResponse,
  BootstrapResponse,
  ConfigUpdateResponse,
  DashboardConfig,
  HaDiscoverySummary,
  HaServiceCallRequest,
  KlipperCommandRequest,
  KlipperStatusResponse,
  LoginResponse,
  ServiceCallResponse,
} from '@home-dashboard/shared';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

type UnauthorizedListener = () => void;

const unauthorizedListeners = new Set<UnauthorizedListener>();

export function onUnauthorized(listener: UnauthorizedListener): () => void {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
}

function notifyUnauthorized(): void {
  for (const listener of unauthorizedListeners) {
    try {
      listener();
    } catch {
      // Ignore listener errors to avoid disrupting request cleanup
    }
  }
}

interface RequestOptions {
  skipUnauthorizedHandler?: boolean;
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  options: RequestOptions = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      headers,
      credentials: 'include',
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Nepodařilo se spojit se serverem.');
  }

  const contentType = response.headers.get('content-type') ?? '';
  let data: unknown = null;
  if (contentType.includes('application/json')) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const errObj =
      data && typeof data === 'object'
        ? (data as { error?: string; code?: string; message?: string })
        : {};
    const code = errObj.code ?? errObj.error ?? `HTTP_${response.status}`;
    const message =
      errObj.message ??
      (response.status === 401
        ? 'Relace vypršela. Přihlas se prosím znovu.'
        : `Požadavek selhal (HTTP ${response.status}).`);

    if (response.status === 401 && !options.skipUnauthorizedHandler) {
      notifyUnauthorized();
    }

    throw new ApiError(response.status, code, message);
  }

  return data as T;
}

export const api = {
  authMe(): Promise<AuthMeResponse> {
    return request<AuthMeResponse>('/api/v1/auth/me', { method: 'GET' }, { skipUnauthorizedHandler: true });
  },

  login(password: string): Promise<LoginResponse> {
    return request<LoginResponse>(
      '/api/v1/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ password }),
      },
      { skipUnauthorizedHandler: true },
    );
  },

  async logout(): Promise<void> {
    await request<{ ok: boolean }>(
      '/api/v1/auth/logout',
      { method: 'POST' },
      { skipUnauthorizedHandler: true },
    );
  },

  getBootstrap(): Promise<BootstrapResponse> {
    return request<BootstrapResponse>('/api/v1/ha/bootstrap', { method: 'GET' });
  },

  getDiscovery(): Promise<HaDiscoverySummary> {
    return request<HaDiscoverySummary>('/api/v1/ha/discovery', { method: 'GET' });
  },

  callService(req: HaServiceCallRequest): Promise<ServiceCallResponse> {
    return request<ServiceCallResponse>('/api/v1/ha/service', {
      method: 'POST',
      body: JSON.stringify(req),
    });
  },

  saveConfig(config: DashboardConfig): Promise<ConfigUpdateResponse> {
    return request<ConfigUpdateResponse>('/api/v1/config', {
      method: 'PUT',
      body: JSON.stringify(config),
    });
  },

  getKlipperStatus(): Promise<KlipperStatusResponse> {
    return request<KlipperStatusResponse>('/api/v1/klipper/status', { method: 'GET' });
  },

  sendKlipperCommand(req: KlipperCommandRequest): Promise<KlipperStatusResponse> {
    return request<KlipperStatusResponse>('/api/v1/klipper/command', {
      method: 'POST',
      body: JSON.stringify(req),
    });
  },
};

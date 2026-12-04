// Authenticated API client for CMS operations with multi-tab real-time sync

const ADMIN_TOKEN_KEY = 'ls_admin_token';
const OPS_TOKEN_KEY = 'ls_ops_token';
const CMS_SYNC_CHANNEL_NAME = 'lapiez_cms_sync';
const CMS_LAST_SYNC_KEY = 'ls_last_cms_sync';

export function getAdminToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem(ADMIN_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAdminToken(token: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(ADMIN_TOKEN_KEY, token);
  } catch {}
}

export function removeAdminToken(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(ADMIN_TOKEN_KEY);
  } catch {}
}

export function getOpsToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return sessionStorage.getItem(OPS_TOKEN_KEY) || localStorage.getItem(OPS_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setOpsToken(token: string): void {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(OPS_TOKEN_KEY, token);
  } catch {}
}

export function removeOpsToken(): void {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.removeItem(OPS_TOKEN_KEY);
    localStorage.removeItem(OPS_TOKEN_KEY);
  } catch {}
}

/**
 * Authenticated fetch for shared Admin + Manager UI endpoints (Riders, Dispatch, Orders, Ops).
 * Sends cookies AND any available Admin or Manager/Staff bearer token.
 */
export async function opsFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const adminToken = getAdminToken();
  const opsToken = getOpsToken();
  const headers = new Headers(init.headers || {});

  if (!headers.has('Content-Type') && !(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  if (!headers.has('X-Requested-With')) {
    headers.set('X-Requested-With', 'XMLHttpRequest');
  }

  if (opsToken) {
    if (!headers.has('x-staff-token')) {
      headers.set('x-staff-token', opsToken);
    }
    if (!headers.has('x-admin-token') && !adminToken) {
      headers.set('x-admin-token', opsToken);
    }
    if (!headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${opsToken}`);
    }
  }

  if (adminToken) {
    if (!headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${adminToken}`);
    }
    if (!headers.has('x-admin-token')) {
      headers.set('x-admin-token', adminToken);
    }
  }

  return fetch(input, {
    ...init,
    headers,
    credentials: 'include',
  });
}

/**
 * Authenticated fetch for CMS and Admin endpoints.
 * Relies on the HttpOnly session cookie (credentials: 'include') and signed session token.
 * NEVER embeds or sends hardcoded master passkeys from client code.
 */
export async function adminFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const token = getAdminToken();
  const headers = new Headers(init.headers || {});

  if (!headers.has('Content-Type') && !(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  if (!headers.has('X-Requested-With')) {
    headers.set('X-Requested-With', 'XMLHttpRequest');
  }

  if (token) {
    if (!headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    if (!headers.has('x-admin-token')) {
      headers.set('x-admin-token', token);
    }
  }

  return fetch(input, {
    ...init,
    headers,
    credentials: 'include',
  });
}

let broadcastDebounceTimer: NodeJS.Timeout | null = null;

export function broadcastCmsUpdate(source: string = 'admin'): void {
  if (typeof window === 'undefined') return;

  if (broadcastDebounceTimer) {
    clearTimeout(broadcastDebounceTimer);
  }

  broadcastDebounceTimer = setTimeout(() => {
    const now = Date.now().toString();
    try {
      localStorage.setItem(CMS_LAST_SYNC_KEY, now);
    } catch {}

    try {
      if (typeof BroadcastChannel !== 'undefined') {
        const channel = new BroadcastChannel(CMS_SYNC_CHANNEL_NAME);
        channel.postMessage({ type: 'CMS_MUTATION', timestamp: now, source });
        channel.close();
      }
    } catch {}
  }, 120);
}

export function subscribeToCmsUpdates(onUpdate: () => void): () => void {
  if (typeof window === 'undefined') return () => {};

  let channel: BroadcastChannel | null = null;
  let syncDebounceTimer: NodeJS.Timeout | null = null;

  const debouncedOnUpdate = () => {
    if (syncDebounceTimer) clearTimeout(syncDebounceTimer);
    syncDebounceTimer = setTimeout(() => {
      onUpdate();
    }, 300);
  };

  const handleStorage = (e: StorageEvent) => {
    if (e.key === CMS_LAST_SYNC_KEY && e.newValue) {
      debouncedOnUpdate();
    }
  };

  try {
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(CMS_SYNC_CHANNEL_NAME);
      channel.onmessage = (event) => {
        if (event.data?.type === 'CMS_MUTATION') {
          debouncedOnUpdate();
        }
      };
    }
  } catch {}

  window.addEventListener('storage', handleStorage);

  return () => {
    if (syncDebounceTimer) clearTimeout(syncDebounceTimer);
    window.removeEventListener('storage', handleStorage);
    if (channel) {
      try {
        channel.close();
      } catch {}
    }
  };
}

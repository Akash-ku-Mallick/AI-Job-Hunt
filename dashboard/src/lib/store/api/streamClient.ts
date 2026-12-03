/**
 * Authenticated streaming helper for NDJSON endpoints that return incremental
 * progress chunks via ReadableStream (`resp.body.getReader()`), where RTK Query's
 * fetchBaseQuery cannot incrementally consume lines before completion.
 *
 * Lives under `src/lib/store/api/` so all auth token injection and 401 refresh
 * rules stay centralized alongside `baseApi`.
 */

import { Mutex } from 'async-mutex';

const streamRefreshMutex = new Mutex();

async function refreshStreamToken(): Promise<string | null> {
  if (streamRefreshMutex.isLocked()) {
    await streamRefreshMutex.waitForUnlock();
    return typeof window !== 'undefined' ? localStorage.getItem('access_token') : null;
  }
  const release = await streamRefreshMutex.acquire();
  try {
    const refreshToken =
      typeof window !== 'undefined' ? localStorage.getItem('refresh_token') : null;
    const res = await fetch('/api/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(refreshToken ? { refreshToken } : {}),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      tokens?: { accessToken?: string; refreshToken?: string };
    };
    if (data?.tokens?.accessToken && typeof window !== 'undefined') {
      localStorage.setItem('access_token', data.tokens.accessToken);
      if (data.tokens.refreshToken) {
        localStorage.setItem('refresh_token', data.tokens.refreshToken);
      }
      return data.tokens.accessToken;
    }
    return null;
  } catch {
    return null;
  } finally {
    release();
  }
}

export async function authorizedStreamPost(
  path: string,
  body: unknown,
  options?: { accessToken?: string | null; signal?: AbortSignal }
): Promise<Response> {
  const url = path.startsWith('/api') ? path : `/api${path.startsWith('/') ? path : `/${path}`}`;
  const getToken = () =>
    options?.accessToken ||
    (typeof window !== 'undefined' ? localStorage.getItem('access_token') : null);

  const send = (token: string | null) =>
    fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
      signal: options?.signal,
    });

  let res = await send(getToken());
  if (res.status === 401) {
    const refreshed = await refreshStreamToken();
    if (refreshed) {
      res = await send(refreshed);
    }
  }
  return res;
}

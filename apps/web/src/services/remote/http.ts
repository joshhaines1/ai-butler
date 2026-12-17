import type { AppType } from '@butler/api/app';
import { hc } from 'hono/client';

export interface ApiOptions {
  apiUrl: string;
  /** The current access token, or null when signed out. Called before every request. */
  getToken: () => Promise<string | null>;
  /** Tests pass their own. */
  fetch?: typeof fetch;
}

export const OFFLINE = "Can't reach the server. Check your connection and try again.";

/**
 * Sends the token with every request, and turns failures into plain Errors whose message the UI
 * can show as is (see friendlyError).
 */
export function createApi({ apiUrl, getToken, fetch: send = globalThis.fetch.bind(globalThis) }: ApiOptions) {
  const authedFetch: typeof fetch = async (input, init) => {
    const headers = new Headers(init?.headers);
    const token = await getToken();
    if (token) headers.set('Authorization', `Bearer ${token}`);
    try {
      return await send(input, { ...init, headers });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') throw error;
      throw new Error(OFFLINE, { cause: error });
    }
  };

  return {
    rpc: hc<AppType>(apiUrl, { fetch: authedFetch }),
    /** For multipart uploads, which the typed client doesn't describe. */
    send: (path: string, init: RequestInit) => authedFetch(new URL(path, apiUrl), init),
  };
}

export type Api = ReturnType<typeof createApi>;

/** Throws the API's own message for a failed response, or returns it unchanged. */
export async function ok<T extends Response>(response: T): Promise<T> {
  if (response.ok) return response;
  let message = 'Something went wrong on our side. Please try again.';
  try {
    const body = (await response.json()) as { error?: { message?: unknown } };
    if (typeof body.error?.message === 'string') message = body.error.message;
  } catch {
    // Not our error format, for example a proxy's error page.
  }
  throw new Error(message);
}

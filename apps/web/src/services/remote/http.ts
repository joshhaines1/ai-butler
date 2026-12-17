import type { AppType } from '@butler/api/app';
import { hc } from 'hono/client';

export interface ApiOptions {
  apiUrl: string;
  /** The current access token, or null when signed out. Called before every request. */
  getToken: () => Promise<string | null>;
  /** Gets a fresh token after a 401, or null if the session can't be renewed. */
  refreshToken?: () => Promise<string | null>;
  /** Called once a 401 survives a refresh: the session is over. */
  onUnauthorized?: () => void;
  /** Tests pass their own. */
  fetch?: typeof fetch;
  /** Waits between retries, in milliseconds. Tests shorten them. */
  retryDelays?: readonly number[];
}

export const OFFLINE = "Can't reach the server. Check your connection and try again.";
export const SIGNED_OUT = 'Your session has ended. Sign in again.';

/** True for the error thrown once the session is over. The sign-out it triggers handles it. */
export const isSignedOut = (error: unknown) => error instanceof Error && error.message === SIGNED_OUT;

/** A refusal from the API, carrying its code. Still a plain Error, so the UI shows the message. */
export type ApiFailure = Error & { code?: string; status?: number; retryAfter?: number };

/** Seconds until a rate-limited request may be sent again, or null if it wasn't rate limited. */
export const rateLimitedFor = (error: unknown): number | null => {
  const failure = error as ApiFailure;
  return failure instanceof Error && failure.code === 'rate_limited' ? (failure.retryAfter ?? 60) : null;
};

/** True for the error thrown when the server couldn't be reached at all. */
export const isOffline = (error: unknown) => error instanceof Error && error.message === OFFLINE;

/*
 * Retried automatically: reads, and writes that give the same result when repeated. A new
 * garment, draft, wear, look or note is not retried, because a request that reached the server
 * before the connection dropped would be saved twice.
 */
const IDEMPOTENT_POSTS = [/\/butler\/suggest$/, /\/commit$/, /\/remove$/, /\/remove-samples$/, /\/laundry$/, /\/finish-analysis$/];
function isRetryable(method: string, url: string) {
  if (method === 'GET' || method === 'PATCH' || method === 'DELETE') return true;
  const path = new URL(url).pathname;
  return method === 'POST' && IDEMPOTENT_POSTS.some((pattern) => pattern.test(path));
}

/** Busy or briefly unavailable, as opposed to a request the server refused. */
const TRANSIENT = new Set([408, 429, 502, 503, 504]);

/** The browser finishes a keepalive request after the page closes, which autosave relies on. */
const KEEPALIVE_LIMIT = 60 * 1024;

const isAbort = (error: unknown) => error instanceof DOMException && error.name === 'AbortError';
const wait = (ms: number, signal?: AbortSignal | null) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(signal.reason);
    }, { once: true });
  });

/**
 * Sends the token with every request. Retries what is safe to retry, renews the session once on
 * a 401, and turns failures into plain Errors whose message the UI can show as is.
 */
export function createApi(options: ApiOptions) {
  const {
    apiUrl, getToken, refreshToken, onUnauthorized,
    fetch: send = globalThis.fetch.bind(globalThis),
    retryDelays = [400, 1500],
  } = options;

  async function attempt(url: string, init: RequestInit, token: string | null) {
    const headers = new Headers(init.headers);
    if (token) headers.set('Authorization', `Bearer ${token}`);
    const small = typeof init.body === 'string' && init.body.length < KEEPALIVE_LIMIT;
    return send(url, { ...init, headers, keepalive: init.method === 'PATCH' && small });
  }

  const authedFetch = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = input instanceof Request ? input.url : input.toString();
    const method = (init.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const retries = isRetryable(method, url) ? retryDelays : [];
    let token = await getToken();
    let renewed = false;

    for (let tries = 0; ; tries++) {
      let response: Response;
      try {
        response = await attempt(url, init, token);
      } catch (error) {
        if (isAbort(error)) throw error;
        if (tries < retries.length) {
          await wait(retries[tries]!, init.signal);
          continue;
        }
        throw new Error(OFFLINE, { cause: error });
      }

      if (response.status === 401) {
        if (!renewed && refreshToken) {
          renewed = true;
          token = await refreshToken().catch(() => null);
          if (token) {
            tries--; // A renewal isn't a retry.
            continue;
          }
        }
        onUnauthorized?.();
        throw new Error(SIGNED_OUT);
      }

      if (TRANSIENT.has(response.status) && tries < retries.length) {
        const after = Number(response.headers.get('Retry-After'));
        // Told to come back much later, as with a rate limit: waiting here would only be refused again.
        if (after > 10) return response;
        await wait(after > 0 ? after * 1000 : retries[tries]!, init.signal);
        continue;
      }
      return response;
    }
  };

  return {
    rpc: hc<AppType>(apiUrl, { fetch: authedFetch as typeof fetch }),
    /** For multipart uploads, which the typed client doesn't describe. */
    send: (path: string, init: RequestInit) => authedFetch(new URL(path, apiUrl), init),
  };
}

export type Api = ReturnType<typeof createApi>;

/** Throws the API's own message for a failed response, or returns it unchanged. */
export async function ok<T extends Response>(response: T): Promise<T> {
  if (response.ok) return response;
  let message = TRANSIENT.has(response.status)
    ? 'The server is busy right now. Please try again in a moment.'
    : 'Something went wrong on our side. Please try again.';
  let code: string | undefined;
  try {
    const body = (await response.json()) as { error?: { message?: unknown; code?: unknown } };
    if (typeof body.error?.message === 'string') message = body.error.message;
    if (typeof body.error?.code === 'string') code = body.error.code;
  } catch {
    // Not our error format, for example a proxy's error page.
  }
  const after = Number(response.headers.get('Retry-After'));
  const failure: ApiFailure = Object.assign(new Error(message), { code, status: response.status });
  if (after > 0) failure.retryAfter = after;
  throw failure;
}

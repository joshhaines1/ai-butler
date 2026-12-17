import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

/** Every error leaves the API as `{ error: { code, message } }`. Messages are safe to show. */
export interface ApiErrorBody {
  error: { code: string; message: string };
}

export class ApiError extends HTTPException {
  constructor(
    status: ContentfulStatusCode,
    readonly code: string,
    message: string,
  ) {
    super(status, { message });
  }
}

export const unauthorized = () => new ApiError(401, 'unauthorized', 'Your session has ended. Sign in again.');
export const notFound = (what = 'That item') => new ApiError(404, 'not_found', `${what} wasn't found.`);

export function handleError(error: Error, c: Context) {
  if (error instanceof ApiError) {
    return c.json<ApiErrorBody>({ error: { code: error.code, message: error.message } }, error.status);
  }
  if (error instanceof HTTPException) {
    return c.json<ApiErrorBody>({ error: { code: 'bad_request', message: error.message } }, error.status);
  }
  console.error(error);
  return c.json<ApiErrorBody>({ error: { code: 'internal', message: 'Something went wrong on our side.' } }, 500);
}

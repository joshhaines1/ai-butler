import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { ZodError } from 'zod';

/** Every error leaves the API as `{ error: { code, message } }`. Messages are safe to show. */
export interface ApiErrorBody {
  error: { code: string; message: string };
}

export class ApiError extends HTTPException {
  constructor(
    status: ContentfulStatusCode,
    readonly code: string,
    message: string,
    readonly headers: Record<string, string> = {},
  ) {
    super(status, { message });
  }
}

export const unauthorized = () => new ApiError(401, 'unauthorized', 'Your session has ended. Sign in again.');
export const notFound = (what = 'That item') => new ApiError(404, 'not_found', `${what} wasn't found.`);

export function handleError(error: Error, c: Context) {
  if (error instanceof ApiError) {
    return c.json<ApiErrorBody>({ error: { code: error.code, message: error.message } }, error.status, error.headers);
  }
  // A patch that broke a rule once applied, such as a type from another category.
  if (error instanceof ZodError) {
    return c.json<ApiErrorBody>({ error: { code: 'invalid', message: "That change isn't valid." } }, 400);
  }
  // Hono's own rejections, such as malformed JSON or a body over the limit. Its wording is for
  // developers, so replace it.
  if (error instanceof HTTPException) {
    const tooLarge = error.status === 413;
    return c.json<ApiErrorBody>(
      { error: tooLarge ? { code: 'too_large', message: 'That upload is too large.' } : { code: 'invalid', message: "That request isn't valid." } },
      error.status,
    );
  }
  console.error(error);
  return c.json<ApiErrorBody>({ error: { code: 'internal', message: 'Something went wrong on our side.' } }, 500);
}

const STORAGE_FULL =
  "This device is out of storage, so that wasn't saved. Free up some space, or export and remove a few items, then try again.";

export function friendlyError(error: unknown): string {
  // Dexie wraps the browser's error, so look inside it too.
  let current = error as { name?: string; message?: string; inner?: unknown } | null | undefined;
  for (let depth = 0; current && depth < 4; depth++) {
    if (current.name === 'QuotaExceededError' || current.message?.includes('QuotaExceededError')) return STORAGE_FULL;
    current = current.inner as typeof current;
  }
  // Plain Errors are ours and already written for people.
  if (error instanceof Error && (error.name === 'Error' || error.name === 'InvalidAgentResponse')) return error.message;
  console.error(error);
  return 'Something went wrong and that didn’t save. Please try again.';
}

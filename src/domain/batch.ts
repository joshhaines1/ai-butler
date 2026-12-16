import type { Edit, Editable } from './garments';
import type { DetailKey, Draft, FieldSource } from './schemas';

/** Not colors or name: those belong to the individual photo. */
export const COPYABLE = [
  'category', 'subcategory', 'formality', 'warmth', 'waterResistant',
  'seasons', 'occasions', 'pattern', 'materials', 'fit', 'brand', 'size', 'tags',
] as const satisfies readonly DetailKey[];
export type CopyKey = (typeof COPYABLE)[number];

/**
 * What "apply to the rest" writes to one draft. Only the user's own choices are copied. They fill
 * blanks, and replace the target's guesses (including one still being worked out) only on request.
 */
export function copyPatch(source: Editable, target: Draft, keys: readonly CopyKey[], replaceGuesses = false): Edit {
  if (!replaceGuesses && target.analysis.status === 'pending') return {};

  const edit: Record<string, unknown> = {};
  const fieldSource: FieldSource = {};
  const writable = (key: CopyKey) => !target.fieldSource[key] || (replaceGuesses && target.fieldSource[key] !== 'user');

  for (const key of keys) {
    if (source.fieldSource[key] !== 'user' || !writable(key)) continue;
    if (key === 'subcategory') {
      // A type only makes sense inside its own category.
      const category = 'category' in edit ? edit.category : target.category;
      if (category !== source.category) continue;
    }
    edit[key] = source[key];
    fieldSource[key] = 'user';
  }
  return Object.keys(edit).length ? { ...edit, fieldSource } : {};
}

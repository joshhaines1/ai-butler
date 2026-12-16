import { preferenceOf } from './preference';
import { NO_ANALYSIS, type DetailKey, type Details, type Draft, type FieldSource, type Garment, type WearEvent } from './schemas';
import { CATEGORY_LABEL, SUBCATEGORIES, humanize, subcategoryDefaults, type Category } from './vocab';

export const emptyDetails = (): Details => ({
  name: '', description: '', category: null, subcategory: null, colors: [], pattern: null,
  materials: [], brand: '', size: '', fit: null, formality: 3, warmth: 3, waterResistant: false,
  seasons: [], occasions: [], tags: [],
});

export const newDraft = (id: string, userId: string, imageId: string): Draft => ({
  ...emptyDetails(),
  id, userId, imageId,
  createdAt: new Date().toISOString(),
  preference: preferenceOf('normal'),
  pinned: false,
  fieldSource: {},
  analysis: NO_ANALYSIS,
});

export type Editable = Details & { fieldSource: FieldSource };
export type Edit<T = Editable> = Partial<T> & { fieldSource?: FieldSource };

/*
 * An edit carries only what changed, and is applied to the latest record with applyEdit, in
 * storage and on screen. That is what lets the AI answer while the user is typing: neither
 * side writes back a stale copy of the other's fields.
 */

const fits = (category: Category | null, type: string) => !!category && Object.hasOwn(SUBCATEGORIES[category], type);

/** Applies an edit, along with everything that follows from it. */
export function applyEdit<T extends Editable>(current: T, edit: Edit<T>): T {
  const next: T = { ...current, ...edit, fieldSource: { ...current.fieldSource, ...edit.fieldSource } };

  if (next.subcategory && !fits(next.category, next.subcategory)) {
    next.subcategory = null;
    delete next.fieldSource.subcategory;
  }
  if (next.subcategory !== current.subcategory) {
    const defaults = subcategoryDefaults(next.category, next.subcategory);
    if (defaults) {
      // The lookup table only fills blanks. A value from the user or the AI is better.
      if (!next.fieldSource.formality) next.formality = defaults.formality;
      if (!next.fieldSource.warmth) next.warmth = defaults.warmth;
    }
  }
  return next;
}

/** Folds a later edit into an earlier one that hasn't been saved yet. */
export function combineEdits<T extends Editable>(earlier: Edit<T>, later: Edit<T>): Edit<T> {
  const next: Edit<T> = { ...earlier, ...later };
  if (earlier.fieldSource || later.fieldSource) next.fieldSource = { ...earlier.fieldSource, ...later.fieldSource };
  if (later.category && next.subcategory && !fits(later.category, next.subcategory)) next.subcategory = null;
  return next;
}

/** A user's edit to one field. */
export function editField<K extends DetailKey>(item: Editable, key: K, value: Details[K]): Edit {
  const edit: Edit = { fieldSource: { [key]: 'user' } };
  (edit as Record<string, unknown>)[key] = value;
  // Choosing a type confirms its category, so a late AI answer can't move it out from under the type.
  if (key === 'subcategory' && value && item.category) {
    edit.category = item.category;
    edit.fieldSource!.category = 'user';
  }
  return edit;
}

/** The part of the AI's guesses that may be written. It never replaces anything the user set. */
export function mergeSuggestedTags(item: Editable, suggested: Partial<Details>): Edit {
  const edit: Record<string, unknown> = {};
  const fieldSource: FieldSource = {};
  const category = item.fieldSource.category === 'user' ? item.category : (suggested.category ?? item.category);

  for (const [key, value] of Object.entries(suggested) as [DetailKey, unknown][]) {
    if (value === undefined || value === null || value === '' || item.fieldSource[key] === 'user') continue;
    // Colors are measured from the pixels. Models are poor at hex codes.
    if (key === 'colors') continue;
    if (key === 'subcategory' && !fits(category, value as string)) continue;
    edit[key] = value;
    fieldSource[key] = 'ai';
  }
  return Object.keys(edit).length ? { ...edit, fieldSource } : {};
}

export function displayName(item: Pick<Details, 'name' | 'colors' | 'category' | 'subcategory'>) {
  if (item.name.trim()) return item.name.trim();
  const kind = item.subcategory ? humanize(item.subcategory) : item.category ? CATEGORY_LABEL[item.category] : 'New item';
  const color = item.colors[0]?.family;
  return color ? `${humanize(color)} ${kind.toLowerCase()}` : kind;
}

/** Never, laundry and stored are hard exclusions. A pin does not override them. */
export const isEligible = (g: Pick<Garment, 'status' | 'preference'>) =>
  g.status === 'available' && g.preference.level !== 'never';

export interface WearStats {
  count: number;
  last: string | null;
}

/** Derived from history so undo is always correct. Planned (future) wears don't count yet. */
export function wearStats(events: WearEvent[], now = new Date()) {
  const stats = new Map<string, WearStats>();
  const cutoff = now.toISOString();
  for (const event of events) {
    if (event.wornAt > cutoff) continue;
    for (const id of new Set(event.garmentIds)) {
      const current = stats.get(id) ?? { count: 0, last: null };
      stats.set(id, {
        count: current.count + 1,
        last: !current.last || event.wornAt > current.last ? event.wornAt : current.last,
      });
    }
  }
  return stats;
}

export const combinationKey = (ids: string[]) => [...ids].sort().join('|');

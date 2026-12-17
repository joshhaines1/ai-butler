import type { Option } from '@/components/ui';
import { PREFERENCE_LEVELS } from '@butler/domain/preference';
import {
  CATEGORIES, CATEGORY_LABEL, COLOR_FAMILIES, COLOR_HEX, CONDITIONS, FITS, MATERIALS,
  OCCASIONS, PATTERNS, SEASONS, STATUSES, STATUS_LABEL, humanize,
} from '@butler/domain/vocab';
import { CONDITION_LABEL } from './format';

const labeled = <T extends string>(values: readonly T[], label: (value: T) => string = humanize): Option<T>[] =>
  values.map((value) => ({ value, label: label(value) }));

export const categoryOptions = labeled(CATEGORIES, (v) => CATEGORY_LABEL[v]);
export const colorOptions = COLOR_FAMILIES.map((value) => ({ value, label: humanize(value), swatch: COLOR_HEX[value] }));
export const occasionOptions = labeled(OCCASIONS);
export const seasonOptions = labeled(SEASONS);
export const preferenceOptions = labeled(PREFERENCE_LEVELS);
export const statusOptions = labeled(STATUSES, (v) => STATUS_LABEL[v]);
export const patternOptions = labeled(PATTERNS);
export const materialOptions = labeled(MATERIALS);
export const fitOptions = labeled(FITS);
export const conditionOptions = labeled(CONDITIONS, (v) => CONDITION_LABEL[v]);

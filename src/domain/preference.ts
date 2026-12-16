export const PREFERENCE_LEVELS = ['never', 'rarely', 'normal', 'often', 'favorite'] as const;
export type PreferenceLevel = (typeof PREFERENCE_LEVELS)[number];

export const PREFERENCE_WEIGHT: Record<PreferenceLevel, number> = {
  never: 0, rarely: 0.25, normal: 0.5, often: 0.75, favorite: 1,
};

/** Always build preferences with this, so the level and weight can't disagree. */
export const preferenceOf = (level: PreferenceLevel) => ({ level, weight: PREFERENCE_WEIGHT[level] });

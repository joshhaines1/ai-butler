import { createContext, useContext } from 'react';
import type { OutfitContext, WearEvent } from '@butler/domain/schemas';

export interface Wearing {
  busy: boolean;
  wear(input: { garmentIds: string[]; wornAt: Date; context: OutfitContext | null }): Promise<WearEvent | null>;
}

export const WearContext = createContext<Wearing | null>(null);
export function useWearing() {
  const value = useContext(WearContext);
  if (!value) throw new Error('useWearing needs a WearProvider');
  return value;
}

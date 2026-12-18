import { suggest } from '@butler/domain/butler';
import { planTrip } from '@butler/domain/trip';
import type { Garment, WearEvent } from '@butler/domain/schemas';
import { newId } from '@/lib/id';
import type { ButlerService } from '../contracts';

/** The rules butler, run in the browser on the closet in this browser. */
export function createDemoButler(
  garments: () => Promise<Garment[]>,
  events: () => Promise<WearEvent[]>,
): ButlerService {
  return {
    isDemo: true,
    async suggestOutfits(request) {
      const [closet, history] = await Promise.all([garments(), events()]);
      return suggest(closet, history, request, newId);
    },
    async planTrip(request) {
      return planTrip(await garments(), request);
    },
  };
}

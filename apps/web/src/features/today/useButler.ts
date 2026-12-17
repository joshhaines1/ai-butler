import { useMutation } from '@tanstack/react-query';
import { useUser } from '@/app/session';
import { useToast } from '@/components/toast';
import { validateSuggestions } from '@butler/domain/outfits';
import { suggestRequestSchema, type OutfitContext } from '@butler/domain/schemas';
import { friendlyError } from '@/lib/errors';
import { newId } from '@/lib/id';

interface Ask {
  context: OutfitContext;
  timeZone: string;
  latitude: number | null;
  exclude: string[][];
  locked?: string[];
  swap?: string;
}

export function useButler() {
  const { api } = useUser();
  const toast = useToast();
  return useMutation({
    mutationFn: async ({ context, timeZone, latitude, exclude, locked = [], swap }: Ask) => {
      // Read fresh, so edits made a moment ago count.
      const [profile, rejected] = await Promise.all([api.profile.get(), api.feedback.list()]);
      const request = suggestRequestSchema.parse({
        ...context,
        requestId: newId(),
        timeZone,
        latitude,
        profile,
        excludeCombinations: [...rejected.map((row) => row.garmentIds), ...exclude],
        lockedGarmentIds: locked,
        swapGarmentId: swap,
      });
      const raw = await api.butler.suggestOutfits(request);
      return validateSuggestions(raw, request, await api.closet.list());
    },
    onError: (error) => toast(friendlyError(error), { tone: 'error' }),
  });
}

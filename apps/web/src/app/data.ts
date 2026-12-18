import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { useToast } from '@/components/toast';
import { wearStats } from '@butler/domain/garments';
import { friendlyError } from '@/lib/errors';
import { isSignedOut, type UserServices } from '@/services';
import { useUser } from './session';

function useUserQuery<T>(key: string, load: (api: UserServices) => Promise<T>) {
  const { user, api } = useUser();
  return useQuery({
    queryKey: ['user', user.id, key],
    queryFn: () => load(api),
    // A read refused because the session ended waits on the loading screen while the sign-out it
    // started takes the user to sign-in. Thrown, it would leave the error page up instead.
    throwOnError: (error) => !isSignedOut(error),
  });
}

export const useProfile = () => useUserQuery('profile', (api) => api.profile.get());
export const useGarments = () => useUserQuery('garments', (api) => api.closet.list());
export const useDrafts = () => useUserQuery('drafts', (api) => api.drafts.list());
export const useWears = () => useUserQuery('wears', (api) => api.wears.list());
export const useLooks = () => useUserQuery('looks', (api) => api.looks.list());
export const useTrips = () => useUserQuery('trips', (api) => api.trips.list());
export const useFeedback = () => useUserQuery('feedback', (api) => api.feedback.list());

export function useGarmentMap() {
  const { data } = useGarments();
  return useMemo(() => new Map(data?.map((g) => [g.id, g])), [data]);
}

export function useWearStats() {
  const { data } = useWears();
  return useMemo(() => wearStats(data ?? []), [data]);
}

export function useRefresh() {
  const { user } = useUser();
  const client = useQueryClient();
  return useCallback(() => client.invalidateQueries({ queryKey: ['user', user.id] }), [client, user.id]);
}

/**
 * A write: refreshes the user's data afterwards and reports failures in a toast.
 *
 * The refresh often unmounts whatever started the write (deleting the item you're viewing), and
 * React Query drops a mutate() callback once that happens. So mutate here follows the promise.
 */
export function useAction<V = void, R = unknown>(run: (api: UserServices, input: V) => Promise<R>) {
  const { api } = useUser();
  const refresh = useRefresh();
  const toast = useToast();
  const mutation = useMutation({
    mutationFn: (input: V) => run(api, input),
    onSuccess: () => refresh(),
    onError: (error) => toast(friendlyError(error), { tone: 'error' }),
  });
  const { mutateAsync } = mutation;

  const mutate = useCallback((input: V, options?: { onSuccess?(result: R): void }) => {
    mutateAsync(input).then(
      (result) => options?.onSuccess?.(result),
      () => {}, // Already reported by onError.
    );
  }, [mutateAsync]);

  return { mutate, mutateAsync, isPending: mutation.isPending };
}

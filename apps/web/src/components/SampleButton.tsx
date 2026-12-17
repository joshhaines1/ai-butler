import { useAction } from '@/app/data';
import { buildSampleCloset } from '@/lib/sampleCloset';
import { useToast } from './toast';
import { Button } from './ui';

export function SampleButton() {
  const toast = useToast();
  const load = useAction(async (api) => {
    const items = await buildSampleCloset();
    await api.closet.createMany(items);
  });
  return (
    <Button disabled={load.isPending} onClick={() => load.mutate(undefined, { onSuccess: () => toast('Sample closet loaded.') })}>
      {load.isPending ? 'Loading samples…' : 'Try a sample closet'}
    </Button>
  );
}

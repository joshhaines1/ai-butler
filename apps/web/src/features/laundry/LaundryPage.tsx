import { Check } from 'lucide-react';
import { Link } from 'react-router';
import { useAction, useGarments } from '@/app/data';
import { PhotoRow } from '@/components/PhotoRow';
import { Photo } from '@/components/Photo';
import { useToast } from '@/components/toast';
import { Button, Empty, Loading, PageHeader, buttonClass } from '@/components/ui';
import { displayName } from '@butler/domain/garments';
import { plural } from '@/lib/format';
import creamLinenTop from '@/images/cream-linen-top.webp';
import denimShorts from '@/images/denim-shorts.webp';

const EMPTY_PHOTOS = [creamLinenTop, denimShorts];

export function LaundryPage() {
  const { data } = useGarments();
  const toast = useToast();
  const setStatus = useAction((api, input: { ids: string[]; status: 'available' | 'laundry' }) =>
    api.closet.update(input.ids, { status: input.status }));

  if (!data) return <Loading />;
  const washing = data.filter((g) => g.status === 'laundry');

  const markClean = (ids: string[]) =>
    setStatus.mutate({ ids, status: 'available' }, {
      onSuccess: () => toast(`${plural(ids.length, 'piece')} back in the closet.`, {
        action: { label: 'Undo', run: () => setStatus.mutate({ ids, status: 'laundry' }) },
      }),
    });

  return (
    <>
      <PageHeader
        title="Laundry"
        sub={washing.length ? `${plural(washing.length, 'piece')} in the wash. They won’t be suggested until they’re clean.` : undefined}
        actions={washing.length > 0 && (
          <Button variant="primary" disabled={setStatus.isPending} onClick={() => markClean(washing.map((g) => g.id))}>
            <Check size={18} />
            All clean
          </Button>
        )}
      />
      {washing.length ? (
        <ul aria-label="In the wash" className="card divide-y divide-line px-3 md:px-5">
          {washing.map((g) => (
            <li key={g.id} className="flex items-center gap-3 py-3">
              <Link to={`/closet/${g.id}`} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl">
                <span className="shrink-0 rounded-[10px] bg-board p-1"><Photo id={g.imageId} className="h-16 w-12 rounded-lg" /></span>
                <span className="min-w-0 text-[15px] font-medium break-words">{displayName(g)}</span>
              </Link>
              <Button aria-label={`Mark ${displayName(g)} clean`} onClick={() => markClean([g.id])}>Clean</Button>
            </li>
          ))}
        </ul>
      ) : (
        <Empty art={<PhotoRow photos={EMPTY_PHOTOS} className="h-full" />} title="Nothing in the wash" actions={<Link to="/closet" className={buttonClass()}>Open closet</Link>}>
          When you wear an outfit, I’ll offer to move it here.
        </Empty>
      )}
    </>
  );
}

import { ArrowLeft, Shirt, Trash2 } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router';
import { useAction, useGarments, useWearStats } from '@/app/data';
import { useUser } from '@/app/session';
import { garmentMerge, useAutosave } from '@/app/useAutosave';
import { GarmentForm } from '@/components/GarmentForm';
import { Photo } from '@/components/Photo';
import { PreferencePicker } from '@/components/PreferencePicker';
import { useToast } from '@/components/toast';
import { Button, Choice, Confirm, Empty, Loading, PageHeader, buttonClass } from '@/components/ui';
import { displayName } from '@/domain/garments';
import type { Garment, GarmentPatch } from '@/domain/schemas';
import { shortDate } from '@/lib/format';
import { statusOptions } from '@/lib/options';

export function ItemPage() {
  const { id } = useParams();
  const { data } = useGarments();
  if (!data) return <Loading />;
  const garment = data.find((g) => g.id === id);
  if (!garment) {
    return (
      <>
        <PageHeader title="Not found" />
        <Empty icon={<Shirt />} title="That piece isn’t in your closet" actions={<Link to="/closet" className={buttonClass()}>Back to closet</Link>} />
      </>
    );
  }
  return <ItemEditor key={garment.id} garment={garment} />;
}

function ItemEditor({ garment }: { garment: Garment }) {
  const { api } = useUser();
  const navigate = useNavigate();
  const toast = useToast();
  const stats = useWearStats().get(garment.id);
  const { value, change } = useAutosave<Garment>(
    garment,
    (patch) => api.closet.update([garment.id], patch as GarmentPatch),
    garmentMerge<Garment>(),
  );
  const remove = useAction((services) => services.closet.remove([garment.id]));
  const name = displayName(value);

  return (
    <>
      <Button
        variant="ghost"
        className="mb-3 -ml-4"
        // Going back keeps the closet's filters and scroll position.
        onClick={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate('/closet'))}
      >
        <ArrowLeft size={18} />
        Back
      </Button>
      <PageHeader title={name} sub="Changes save as you make them." />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-10">
        <div className="space-y-4 lg:sticky lg:top-6">
          <Photo id={garment.imageId} size="full" fit="contain" alt={name} className="aspect-[3/4] max-h-[60dvh] w-full rounded-3xl border border-line" />
          <dl className="grid grid-cols-2 gap-3 rounded-2xl bg-soft p-4 text-sm">
            <div>
              <dt className="text-muted">Times worn</dt>
              <dd className="text-lg font-semibold">{stats?.count ?? 0}</dd>
            </div>
            <div>
              <dt className="text-muted">Last worn</dt>
              <dd className="text-lg font-semibold">{stats?.last ? shortDate(new Date(stats.last)) : 'Not yet'}</dd>
            </div>
          </dl>
        </div>

        <div className="min-w-0 space-y-6">
          <PreferencePicker preference={value.preference} pinned={value.pinned} onChange={change} />
          <Choice label="Status" options={statusOptions} value={value.status} onChange={(status) => change({ status })} />
          <div className="border-t border-line pt-6">
            <GarmentForm expanded imageId={garment.imageId} value={value} onChange={(patch) => change(patch as Partial<Garment>)} />
          </div>
          <div className="border-t border-line pt-6">
            <Confirm
              trigger={<Button variant="danger"><Trash2 size={17} />Delete this piece</Button>}
              title={`Delete “${name}”?`}
              description="Its photo and details are permanently deleted. Past outfits keep a placeholder."
              action="Delete"
              onConfirm={() => remove.mutate(undefined, {
                onSuccess: () => {
                  toast(`${name} deleted.`);
                  void navigate('/closet', { replace: true });
                },
              })}
            />
          </div>
        </div>
      </div>
    </>
  );
}

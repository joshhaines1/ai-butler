import { Sparkles } from 'lucide-react';
import { useGarments } from '@/app/data';
import { Photo } from '@/components/Photo';
import { Button, Sheet } from '@/components/ui';
import { displayName, isEligible } from '@/domain/garments';
import type { Garment } from '@/domain/schemas';

export function SwapSheet({ garment, inOutfit, busy, onAuto, onPick, onClose }: {
  garment: Garment;
  inOutfit: string[];
  busy: boolean;
  onAuto(): void;
  onPick(next: Garment): void;
  onClose(): void;
}) {
  const { data = [] } = useGarments();
  const options = data.filter((g) => g.category === garment.category && isEligible(g) && !inOutfit.includes(g.id));

  return (
    <Sheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={`Swap ${displayName(garment)}`}
      description="The rest of the outfit stays as it is."
    >
      <Button variant="primary" className="w-full" disabled={busy} onClick={onAuto}>
        <Sparkles size={17} />
        Let the butler choose
      </Button>
      {options.length ? (
        <>
          <p className="mt-5 mb-2 text-sm font-medium">Or choose one yourself</p>
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {options.map((option) => (
              <li key={option.id} className="min-w-0 p-1">
                <button type="button" onClick={() => onPick(option)} className="w-full rounded-xl text-left">
                  <Photo id={option.imageId} className="aspect-[3/4] rounded-xl border border-line" />
                  <span className="mt-1 block truncate text-xs">{displayName(option)}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="mt-5 text-sm text-muted">Nothing else of this kind is available.</p>
      )}
    </Sheet>
  );
}

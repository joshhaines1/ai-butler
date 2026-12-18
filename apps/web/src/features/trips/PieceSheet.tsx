import { Photo } from '@/components/Photo';
import { Button, Sheet } from '@/components/ui';
import { displayName } from '@butler/domain/garments';
import type { Garment } from '@butler/domain/schemas';
import { maxWears } from '@butler/domain/trip';

/** Choose a piece for one day of a trip. Breaking a rewear limit is allowed, but said. */
export function PieceSheet({ title, options, worn, onPick, onRemove, onClose }: {
  title: string;
  options: Garment[];
  /** How many days of the trip already use each piece. */
  worn: Map<string, number>;
  onPick(next: Garment): void;
  onRemove?: () => void;
  onClose(): void;
}) {
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()} title={title} description="The other days stay as they are.">
      {onRemove && <Button className="mb-4 w-full" onClick={onRemove}>Take it out of this day</Button>}
      {options.length ? (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {options.map((option) => (
            <li key={option.id} className="min-w-0 p-1">
              <button type="button" onClick={() => onPick(option)} className="press w-full rounded-xl text-left">
                <Photo id={option.imageId} className="aspect-[3/4] rounded-xl" />
                <span className="mt-1 block truncate text-xs">{displayName(option)}</span>
                {(worn.get(option.id) ?? 0) >= maxWears(option) && <span className="block text-[11px] text-muted">Already worn enough</span>}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">Nothing else is available.</p>
      )}
    </Sheet>
  );
}

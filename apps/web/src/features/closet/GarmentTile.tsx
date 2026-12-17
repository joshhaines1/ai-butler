import { Check, Pin } from 'lucide-react';
import { memo } from 'react';
import { Link } from 'react-router';
import { Photo } from '@/components/Photo';
import { cx } from '@/components/ui';
import { displayName } from '@butler/domain/garments';
import type { Garment } from '@butler/domain/schemas';
import { STATUS_LABEL, humanize } from '@butler/domain/vocab';

interface Props {
  garment: Garment;
  selecting: boolean;
  selected: boolean;
  onToggle(id: string): void;
}

export const GarmentTile = memo(function GarmentTile({ garment, selecting, selected, onToggle }: Props) {
  const { id, imageId, pinned, preference, status } = garment;
  const name = displayName(garment);
  const details = [
    status !== 'available' && STATUS_LABEL[status],
    preference.level !== 'normal' && humanize(preference.level),
  ].filter(Boolean).join(' · ');

  const content = (
    <>
      <div className={cx('relative aspect-[3/4] overflow-hidden rounded-xl bg-white', selected && 'ring-2 ring-ink ring-offset-2 ring-offset-bg')}>
        <Photo id={imageId} className="size-full" />
        {pinned && (
          <span className="absolute top-2 left-2 flex size-7 items-center justify-center rounded-full bg-[#27241f] text-[#fbf8f2] ring-2 ring-white">
            <Pin aria-hidden size={14} fill="currentColor" />
            <span className="sr-only">Pinned</span>
          </span>
        )}
        {selecting && (
          <span aria-hidden className={cx('absolute top-2 right-2 flex size-7 items-center justify-center rounded-full border border-[#27241f]', selected ? 'bg-[#27241f] text-[#fbf8f2]' : 'bg-white text-[#27241f]')}>
            {selected && <Check size={16} />}
          </span>
        )}
      </div>
      <span className="mt-2 block truncate text-sm font-medium">{name}</span>
      <span className="block min-h-4 truncate text-xs text-muted">{details}</span>
    </>
  );

  return (
    <li className="min-w-0 p-1">
      {selecting ? (
        <button type="button" aria-pressed={selected} onClick={() => onToggle(id)} className="press block w-full rounded-xl text-left">
          {content}
        </button>
      ) : (
        <Link to={`/closet/${id}`} className="press block rounded-xl">{content}</Link>
      )}
    </li>
  );
});

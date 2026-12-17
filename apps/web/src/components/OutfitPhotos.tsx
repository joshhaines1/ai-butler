import { X } from 'lucide-react';
import { Link } from 'react-router';
import { displayName } from '@butler/domain/garments';
import type { Garment } from '@butler/domain/schemas';
import { OutfitBoard } from './OutfitBoard';
import { Photo } from './Photo';

/** A flat lay whose pieces open in the closet. */
export function OutfitPhotos({ ids, garments }: { ids: string[]; garments: Map<string, Garment> }) {
  return (
    <OutfitBoard
      ids={ids}
      piece={(id) => {
        const garment = garments.get(id);
        return garment ? (
          <Link to={`/closet/${id}`} aria-label={displayName(garment)} className="block min-h-11 rounded-lg">
            <Photo id={garment.imageId} className="aspect-[3/4] rounded-lg" />
          </Link>
        ) : (
          <span className="flex aspect-[3/4] items-center justify-center rounded-lg border border-dashed border-control text-center text-[11px] text-muted">
            <span className="sr-only">Removed</span>
            <X aria-hidden size={14} />
          </span>
        );
      }}
    />
  );
}

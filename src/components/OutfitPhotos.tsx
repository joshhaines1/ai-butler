import { Link } from 'react-router';
import { displayName } from '@/domain/garments';
import type { Garment } from '@/domain/schemas';
import { Photo } from './Photo';

export function OutfitPhotos({ ids, garments }: { ids: string[]; garments: Map<string, Garment> }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {ids.map((id) => {
        const garment = garments.get(id);
        return (
          <li key={id} className="w-[72px]">
            {garment ? (
              <Link to={`/closet/${id}`} className="block rounded-xl">
                <Photo id={garment.imageId} className="aspect-[3/4] rounded-xl border border-line" />
                <span className="mt-1 block truncate text-xs text-muted">{displayName(garment)}</span>
              </Link>
            ) : (
              <span className="flex aspect-[3/4] items-center justify-center rounded-xl border border-dashed border-control p-1 text-center text-xs text-muted">
                Removed
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

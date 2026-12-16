import { Link } from 'react-router';
import { Photo } from '@/components/Photo';
import { isEligible } from '@/domain/garments';
import type { Garment } from '@/domain/schemas';
import { plural } from '@/lib/format';
import { categoryOptions } from '@/lib/options';

/** What the butler has to work with, until it's asked. Pinned and favored pieces show first. */
export function ReadyToWear({ garments }: { garments: Garment[] }) {
  const ready = garments
    .filter(isEligible)
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.preference.weight - a.preference.weight);
  if (!ready.length) return null;

  return (
    <section aria-labelledby="ready-title" className="min-w-0">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 id="ready-title" className="text-[22px] leading-7 font-semibold tracking-[-0.015em]">Ready to wear</h2>
        <p className="text-sm text-muted">{plural(ready.length, 'piece')}</p>
      </div>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {categoryOptions.map(({ value, label }) => {
          const pieces = ready.filter((g) => g.category === value);
          if (!pieces.length) return null;
          const [first, ...rest] = pieces;
          return (
            <li key={value} className="min-w-0">
              <Link to={`/closet?category=${value}`} className="press card block p-1.5 hover:bg-soft">
                <span className="grid grid-cols-[2fr_1fr] gap-1.5 rounded-xl bg-board p-1.5">
                  <Photo id={first!.imageId} className="aspect-[3/4] rounded-lg" />
                  <span className="flex flex-col gap-1.5">
                    {rest.slice(0, 2).map((g) => <Photo key={g.id} id={g.imageId} className="aspect-[3/4] rounded-lg" />)}
                  </span>
                </span>
                <span className="flex min-h-11 items-center justify-between gap-2 px-2 text-sm">
                  <span className="truncate font-semibold">{label}</span>
                  <span className="text-muted tabular-nums">{pieces.length}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

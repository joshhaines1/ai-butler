import type { ReactNode } from 'react';
import { cx } from './ui';

const GAP = 6;
const share = (count: number) => `calc((100% - ${(count - 1) * GAP}px) / ${count})`;

/**
 * The flat lay: an outfit set out the way you'd lay it on the bed. The two main pieces are large
 * and the rest sit beneath, so every photo keeps its 3:4 shape.
 */
export function OutfitBoard({ ids, piece, animate, className }: {
  ids: string[];
  piece(id: string): ReactNode;
  animate?: boolean;
  className?: string;
}) {
  const count = ids.length;
  const width = (index: number) => {
    if (count <= 3) return share(Math.max(count, 2));
    return index < 2 ? share(2) : share(Math.max(3, count - 2));
  };
  return (
    <ul className={cx('flex flex-wrap content-center justify-center rounded-[14px] bg-board p-2', animate && 'laying-out', className)} style={{ gap: GAP }}>
      {ids.map((id, index) => (
        <li key={id} className="min-w-0" style={{ width: width(index) }}>{piece(id)}</li>
      ))}
    </ul>
  );
}

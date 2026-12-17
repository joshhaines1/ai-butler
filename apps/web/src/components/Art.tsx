import type { ColorFamily } from '@butler/domain/vocab';
import { garmentArt, type Shape } from '@/lib/sampleCloset';
import { cx } from './ui';

export type Piece = readonly [Shape, ColorFamily];

/** Clothes laid out in a row, using the sample closet's drawings. Decorative. */
export function Art({ pieces, className }: { pieces: readonly Piece[]; className?: string }) {
  return (
    <span aria-hidden className={cx('flex items-center justify-center', className)}>
      {pieces.map(([shape, color]) => (
        <img
          key={shape + color}
          alt=""
          src={`data:image/svg+xml,${encodeURIComponent(garmentArt(shape, color))}`}
          className="aspect-[3/4] h-full min-w-0 object-contain"
        />
      ))}
    </span>
  );
}

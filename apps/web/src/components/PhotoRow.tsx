import { cx } from './ui';

/** A few square photos side by side. Decorative. */
export function PhotoRow({ photos, className }: { photos: string[]; className?: string }) {
  return (
    <div aria-hidden className={cx('flex justify-center gap-2', className)}>
      {photos.map((photo) => (
        <img key={photo} src={photo} alt="" className="aspect-square h-full min-w-0 rounded-xl object-cover" />
      ))}
    </div>
  );
}

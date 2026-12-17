import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useUser } from '@/app/session';
import { sampleAt } from '@butler/domain/color';
import type { Color } from '@butler/domain/schemas';
import { humanize } from '@butler/domain/vocab';
import { readPixels } from '@/lib/image';
import { Button, Sheet } from './ui';

export function Eyedropper({ imageId, count, max, onPick, onClose }: {
  imageId: string;
  count: number;
  max: number;
  onPick(color: Color, as: 'add' | 'replace'): void;
  onClose(): void;
}) {
  const { api, user } = useUser();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [point, setPoint] = useState({ x: 0.5, y: 0.5 });
  const { data: pixels, isError } = useQuery({
    queryKey: ['pixels', user.id, imageId],
    queryFn: async () => {
      const image = await api.images.get(imageId, 'full');
      if (!image) throw new Error('The photo is missing.');
      return readPixels(image);
    },
    staleTime: Infinity,
    gcTime: 0, // Full-size pixels are about 8 MB.
  });

  useEffect(() => {
    if (!pixels || !canvas.current) return;
    canvas.current.width = pixels.width;
    canvas.current.height = pixels.height;
    canvas.current.getContext('2d')?.putImageData(pixels, 0, 0);
  }, [pixels]);

  const clamp = (n: number) => Math.min(1, Math.max(0, n));
  const aim = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    setPoint({ x: clamp((event.clientX - box.left) / box.width), y: clamp((event.clientY - box.top) / box.height) });
  };
  const nudge = (event: KeyboardEvent) => {
    const step = event.shiftKey ? 0.1 : 0.02;
    const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    if (!move) return;
    event.preventDefault();
    setPoint(({ x, y }) => ({ x: clamp(x + move[0]!), y: clamp(y + move[1]!) }));
  };

  const color = pixels ? sampleAt(pixels, point.x * pixels.width, point.y * pixels.height) : null;
  const pick = (as: 'add' | 'replace') => {
    if (!color) return;
    onPick(color, as);
    onClose();
  };

  return (
    <Sheet
      open
      onOpenChange={(open) => !open && onClose()}
      title="Pick the color from the photo"
      description="Tap or drag to an evenly lit part of the fabric."
      footer={
        <>
          {count > 0 && <Button disabled={!color} onClick={() => pick('replace')}>Replace color 1</Button>}
          {count < max && <Button variant="primary" disabled={!color} onClick={() => pick('add')}>Add color</Button>}
        </>
      }
    >
      {pixels && color ? (
        <>
          <div
            role="application"
            aria-label="Photo. Use the arrow keys to move the picker."
            tabIndex={0}
            onKeyDown={nudge}
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture?.(event.pointerId);
              aim(event);
            }}
            onPointerMove={(event) => event.buttons > 0 && aim(event)}
            className="relative mx-auto cursor-crosshair touch-none select-none"
            style={{ width: `min(100%, ${(44 * pixels.width) / pixels.height}dvh)`, aspectRatio: `${pixels.width} / ${pixels.height}` }}
          >
            <canvas ref={canvas} data-testid="eyedropper-canvas" className="size-full rounded-xl" />
            <span
              aria-hidden
              className="pointer-events-none absolute size-9 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white ring-2 ring-[#27241f]"
              style={{ left: `${point.x * 100}%`, top: `${point.y * 100}%` }}
            />
          </div>
          {/* Off to the side, because a finger hides the spot being picked. */}
          <div aria-live="polite" className="mt-4 flex items-center gap-3">
            <span aria-hidden className="size-12 rounded-full border border-control" style={{ background: color.hex }} />
            <p>
              <span data-testid="picked-hex" className="block font-semibold tabular-nums">{color.hex.toUpperCase()}</span>
              <span className="text-sm text-muted">{humanize(color.family)}</span>
            </p>
          </div>
        </>
      ) : (
        <p role="status" className="py-10 text-center text-sm">
          {isError ? 'This photo couldn’t be read.' : 'Opening the photo…'}
        </p>
      )}
    </Sheet>
  );
}

import { useQuery } from '@tanstack/react-query';
import { Pipette, X } from 'lucide-react';
import { useId, useState } from 'react';
import { useUser } from '@/app/session';
import { byProminence, garmentShades } from '@butler/domain/color';
import type { Color, FieldSource } from '@butler/domain/schemas';
import { COLOR_FAMILIES, COLOR_HEX, humanize, type ColorFamily } from '@butler/domain/vocab';
import { readPixels } from '@/lib/image';
import { Eyedropper } from './Eyedropper';
import { IconButton, Select } from './ui';

const MAX_COLORS = 8;
const SOURCE_LABEL: Record<Color['source'], string> = {
  photo: 'Measured from photo',
  eyedropper: 'Picked by you',
  swatch: 'Standard swatch, not measured',
};

export function ColorEditor({ imageId, value, source, onChange }: {
  imageId: string;
  value: Color[];
  source: FieldSource['colors'];
  onChange(colors: Color[]): void;
}) {
  const id = useId();
  const { api, user } = useUser();
  const [picking, setPicking] = useState(false);
  // Read ahead, so a new color lands in its place at once instead of jumping there later.
  const { data: shades = [], isPending } = useQuery({
    queryKey: ['shades', user.id, imageId],
    queryFn: async () => {
      const image = await api.images.get(imageId, 'full');
      if (!image) throw new Error('The photo is missing.');
      return garmentShades(await readPixels(image));
    },
    staleTime: Infinity,
  });
  const rank = (colors: Color[]) => onChange(byProminence(colors, shades));

  return (
    <div role="group" aria-labelledby={id} className="min-w-0 space-y-2">
      <p id={id} className="text-sm font-medium">
        Color
        <span className="ml-2 font-normal text-muted">
          {source === 'photo' ? 'Lighting affects this, so check it' : 'Most prominent first'}
        </span>
      </p>

      {value.length > 0 && (
        <ol aria-label="Colors" className="divide-y divide-line rounded-xl border border-line bg-surface">
          {value.map((color, i) => (
            <li key={i} className="grid grid-cols-[0.75rem_2.25rem_minmax(0,1fr)_2.75rem] items-center gap-x-2.5 gap-y-1 p-2 pl-3">
              <span className="text-center text-sm font-semibold tabular-nums">{i + 1}</span>
              <span aria-hidden className="size-9 rounded-full border border-control" style={{ background: color.hex }} />
              <Select
                aria-label={`Name of color ${i + 1}`}
                className="min-w-0"
                value={color.family}
                onChange={(event) => {
                  const family = event.target.value as ColorFamily;
                  // Renaming keeps a measured hex. A swatch has only its name to go on.
                  const swatch = color.source === 'swatch';
                  const hex = swatch ? COLOR_HEX[family] : color.hex;
                  const next = value.map((c, n) => (n === i ? { ...c, family, hex } : c));
                  if (swatch) rank(next);
                  else onChange(next);
                }}
              >
                {COLOR_FAMILIES.map((family) => <option key={family} value={family}>{humanize(family)}</option>)}
              </Select>
              <IconButton label={`Remove color ${i + 1}`} onClick={() => onChange(value.filter((_, n) => n !== i))}>
                <X size={17} />
              </IconButton>
              <p className="col-span-2 col-start-3 text-xs leading-relaxed text-muted">
                <span className="mr-2 font-semibold text-ink tabular-nums">{color.hex.toUpperCase()}</span>
                <span className="inline-block">{SOURCE_LABEL[color.source]}</span>
              </p>
            </li>
          ))}
        </ol>
      )}

      <div className="flex gap-2">
        <IconButton label="Pick a color from the photo" className="size-12 border border-control bg-surface" disabled={isPending} onClick={() => setPicking(true)}>
          <Pipette size={18} />
        </IconButton>
        {value.length < MAX_COLORS && (
          <Select
            aria-label="Add a color by name"
            className="min-w-0 flex-1 sm:max-w-56"
            disabled={isPending}
            value=""
            onChange={(event) => {
              const family = event.target.value as ColorFamily;
              rank([...value, { family, hex: COLOR_HEX[family], source: 'swatch' }]);
            }}
          >
            <option value="" disabled>Add by name</option>
            {COLOR_FAMILIES.map((family) => <option key={family} value={family}>{humanize(family)}</option>)}
          </Select>
        )}
      </div>

      {picking && (
        <Eyedropper
          imageId={imageId}
          count={value.length}
          max={MAX_COLORS}
          onClose={() => setPicking(false)}
          onPick={(color, as) => rank(as === 'add' ? [...value, color] : [color, ...value.slice(1)])}
        />
      )}
    </div>
  );
}

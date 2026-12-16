import { Pipette, ScanLine, X } from 'lucide-react';
import { useId, useState } from 'react';
import { useUser } from '@/app/session';
import { measureColors } from '@/domain/color';
import type { Color, FieldSource } from '@/domain/schemas';
import { COLOR_FAMILIES, COLOR_HEX, humanize, type ColorFamily } from '@/domain/vocab';
import { friendlyError } from '@/lib/errors';
import { readPixels } from '@/lib/image';
import { Eyedropper } from './Eyedropper';
import { useToast } from './toast';
import { Button, IconButton, Select } from './ui';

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
  const { api } = useUser();
  const toast = useToast();
  const [picking, setPicking] = useState(false);
  const [measuring, setMeasuring] = useState(false);

  async function measure() {
    setMeasuring(true);
    try {
      const image = await api.images.get(imageId, 'full');
      if (!image) throw new Error('This photo is missing.');
      const colors = measureColors(await readPixels(image));
      if (colors.length) onChange(colors);
    } catch (error) {
      toast(friendlyError(error), { tone: 'error' });
    } finally {
      setMeasuring(false);
    }
  }

  return (
    <div role="group" aria-labelledby={id} className="min-w-0 space-y-2">
      <p id={id} className="text-sm font-medium">
        Color
        <span className="ml-2 font-normal text-muted">
          {source === 'photo' ? 'Lighting affects this, so check it' : 'Main color first'}
        </span>
      </p>

      {value.length > 0 && (
        <ul aria-label="Colors" className="divide-y divide-line rounded-2xl border border-line">
          {value.map((color, i) => (
            <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1 p-2 pl-3">
              <span aria-hidden className="size-9 shrink-0 rounded-full border border-control" style={{ background: color.hex }} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold tabular-nums">{color.hex.toUpperCase()}</p>
                <p className="text-xs text-muted">{SOURCE_LABEL[color.source]}</p>
              </div>
              <Select
                aria-label={`Name of color ${i + 1}`}
                className="w-[8.5rem]"
                value={color.family}
                onChange={(event) => {
                  const family = event.target.value as ColorFamily;
                  // Renaming keeps a measured hex. A swatch has only its name to go on.
                  const hex = color.source === 'swatch' ? COLOR_HEX[family] : color.hex;
                  onChange(value.map((c, n) => (n === i ? { ...c, family, hex } : c)));
                }}
              >
                {COLOR_FAMILIES.map((family) => <option key={family} value={family}>{humanize(family)}</option>)}
              </Select>
              {i > 0 && (
                <Button
                  variant="ghost"
                  className="px-3"
                  aria-label={`Make color ${i + 1} the main color`}
                  onClick={() => onChange([color, ...value.filter((_, n) => n !== i)])}
                >
                  Main
                </Button>
              )}
              <IconButton label={`Remove color ${i + 1}`} onClick={() => onChange(value.filter((_, n) => n !== i))}>
                <X size={17} />
              </IconButton>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap gap-2">
        <Button onClick={() => setPicking(true)}>
          <Pipette size={16} />
          Pick from photo
        </Button>
        <Button variant="ghost" disabled={measuring} onClick={() => void measure()}>
          <ScanLine size={16} />
          {value.some((c) => c.source !== 'swatch') ? 'Measure again' : 'Measure from photo'}
        </Button>
        {value.length < MAX_COLORS && (
          <Select
            aria-label="Add a color by name"
            className="w-44"
            value=""
            onChange={(event) => {
              const family = event.target.value as ColorFamily;
              onChange([...value, { family, hex: COLOR_HEX[family], source: 'swatch' }]);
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
          canAdd={value.length > 0 && value.length < MAX_COLORS}
          onClose={() => setPicking(false)}
          onPick={(color, as) => onChange(as === 'extra' ? [...value, color] : [color, ...value.slice(1)])}
        />
      )}
    </div>
  );
}

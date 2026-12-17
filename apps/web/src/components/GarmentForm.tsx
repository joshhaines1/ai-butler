import { ChevronDown } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { editField, type Edit, type Editable } from '@butler/domain/garments';
import type { DetailKey, Details } from '@butler/domain/schemas';
import { FORMALITY_LABEL, SUBCATEGORIES, WARMTH_LABEL, humanize } from '@butler/domain/vocab';
import {
  categoryOptions, fitOptions, materialOptions, occasionOptions, patternOptions, seasonOptions,
} from '@/lib/options';
import { ColorEditor } from './ColorEditor';
import { ChoiceField, MultiField, OptionalField, TextArea, TextField, cx } from './ui';

const ratings = (labels: readonly string[]) => labels.map((label, i) => ({ value: String(i + 1), label }));
const formalityOptions = ratings(FORMALITY_LABEL);
const warmthOptions = ratings(WARMTH_LABEL);
const yesNoOptions = [{ value: 'no', label: 'No' }, { value: 'yes', label: 'Yes' }];

export function GarmentForm({ value, imageId, onChange, expanded = false, belowDescription }: {
  value: Editable;
  imageId: string;
  onChange(patch: Edit): void;
  expanded?: boolean;
  belowDescription?: ReactNode;
}) {
  const [open, setOpen] = useState(expanded);
  const set = <K extends DetailKey>(key: K, next: Details[K]) => onChange(editField(value, key, next));
  const guess = (key: DetailKey) => (value.fieldSource[key] === 'ai' ? 'AI guess' : undefined);
  const types = value.category ? Object.keys(SUBCATEGORIES[value.category]) : [];

  return (
    <div className="space-y-5">
      <TextField label="Name" hint={guess('name')} placeholder="Named for you if left blank" maxLength={120} value={value.name} onValue={(v) => set('name', v)} />
      <div className="space-y-2">
        <TextArea
          label="Description"
          placeholder="My old green college sweatshirt"
          hint={guess('description')}
          rows={2}
          maxLength={2000}
          value={value.description}
          onValue={(v) => set('description', v)}
        />
        {belowDescription}
      </div>
      <div className="grid items-start gap-5 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2">
        <ChoiceField label="Category" hint={guess('category')} placeholder="Choose a category" options={categoryOptions} value={value.category} onChange={(v) => set('category', v)} />
        {value.category && (
          <OptionalField
            label="Type"
            hint={guess('subcategory')}
            options={types.map((type) => ({ value: type, label: humanize(type) }))}
            value={value.subcategory}
            onChange={(v) => set('subcategory', v)}
          />
        )}
      </div>
      <ColorEditor imageId={imageId} value={value.colors} source={value.fieldSource.colors} onChange={(v) => set('colors', v)} />

      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-11 w-full items-center justify-between border-t border-line pt-3 text-sm font-semibold">
        More details
        <ChevronDown aria-hidden size={18} className={cx('transition-[rotate] duration-150 ease-out motion-reduce:transition-none', open && 'rotate-180')} />
      </button>

      {open && (
        <div className="grid items-start gap-5 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2">
          <ChoiceField label="Formality" hint={guess('formality')} options={formalityOptions} value={String(value.formality)} onChange={(v) => set('formality', Number(v))} />
          <ChoiceField label="Warmth" hint={guess('warmth')} options={warmthOptions} value={String(value.warmth)} onChange={(v) => set('warmth', Number(v))} />
          <ChoiceField label="Water resistant" hint={guess('waterResistant')} options={yesNoOptions} value={value.waterResistant ? 'yes' : 'no'} onChange={(v) => set('waterResistant', v === 'yes')} />
          <MultiField label="Seasons" hint={guess('seasons')} empty="All year" options={seasonOptions} value={value.seasons} onChange={(v) => set('seasons', v)} />
          <MultiField label="Occasions" hint={guess('occasions')} empty="Any" options={occasionOptions} value={value.occasions} onChange={(v) => set('occasions', v)} />
          <OptionalField label="Pattern" hint={guess('pattern')} options={patternOptions} value={value.pattern} onChange={(v) => set('pattern', v)} />
          <MultiField label="Material" hint={guess('materials')} options={materialOptions} value={value.materials} onChange={(v) => set('materials', v)} />
          <OptionalField label="Fit" hint={guess('fit')} options={fitOptions} value={value.fit} onChange={(v) => set('fit', v)} />
          <TextField label="Brand" hint={guess('brand')} maxLength={80} value={value.brand} onValue={(v) => set('brand', v)} />
          <TextField label="Size" hint={guess('size')} maxLength={40} value={value.size} onValue={(v) => set('size', v)} />
          <Tags hint={guess('tags')} value={value.tags} onChange={(v) => set('tags', v)} />
        </div>
      )}
    </div>
  );
}

const parseTags = (text: string) =>
  [...new Set(text.split(',').map((tag) => tag.trim().toLowerCase().slice(0, 40).trim()).filter(Boolean))].slice(0, 40);

function Tags({ value, hint, onChange }: { value: string[]; hint?: string; onChange(tags: string[]): void }) {
  const [text, setText] = useState(() => value.join(', '));
  // Keep what's being typed, half-finished commas included, unless the tags changed underneath it.
  const shown = parseTags(text).join() === value.join() ? text : value.join(', ');
  return (
    <TextField
      label="Tags"
      hint={hint ?? 'Separate with commas'}
      value={shown}
      onValue={(next) => {
        setText(next);
        const tags = parseTags(next);
        if (tags.join() !== value.join()) onChange(tags);
      }}
    />
  );
}

import { ChevronDown, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { editField, type Edit, type Editable } from '@/domain/garments';
import type { DetailKey, Details } from '@/domain/schemas';
import { FORMALITY_LABEL, SUBCATEGORIES, WARMTH_LABEL, humanize } from '@/domain/vocab';
import {
  categoryOptions, fitOptions, materialOptions, occasionOptions, patternOptions, seasonOptions,
} from '@/lib/options';
import { ColorEditor } from './ColorEditor';
import { Button, Choice, MultiChoice, OptionalChoice, TextArea, TextField, cx } from './ui';

const ratings = (labels: readonly string[]) => labels.map((label, i) => ({ value: String(i + 1), label }));
const formalityOptions = ratings(FORMALITY_LABEL);
const warmthOptions = ratings(WARMTH_LABEL);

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
    <div className="space-y-6">
      <div className="space-y-2">
        <TextArea
          label="Describe it (optional)"
          placeholder="My old green college sweatshirt"
          hint={guess('description')}
          rows={2}
          maxLength={2000}
          value={value.description}
          onValue={(v) => set('description', v)}
        />
        {belowDescription}
      </div>
      <Choice label="Category" hint={guess('category')} options={categoryOptions} value={value.category} onChange={(v) => set('category', v)} />
      {value.category && (
        <OptionalChoice
          label="Type"
          hint={guess('subcategory')}
          options={types.map((type) => ({ value: type, label: humanize(type) }))}
          value={value.subcategory}
          onChange={(v) => set('subcategory', v)}
        />
      )}
      <ColorEditor imageId={imageId} value={value.colors} source={value.fieldSource.colors} onChange={(v) => set('colors', v)} />
      <TextField label="Name" hint={guess('name')} placeholder="Filled in from the color and type if left blank" maxLength={120} value={value.name} onValue={(v) => set('name', v)} />

      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-11 w-full items-center justify-between border-t border-line pt-3 text-sm font-semibold">
        More details
        <ChevronDown aria-hidden size={18} className={cx('transition', open && 'rotate-180')} />
      </button>

      {open && (
        <div className="space-y-6">
          <Choice label="Formality" hint={guess('formality')} options={formalityOptions} value={String(value.formality)} onChange={(v) => set('formality', Number(v))} />
          <Choice label="Warmth" hint={guess('warmth')} options={warmthOptions} value={String(value.warmth)} onChange={(v) => set('warmth', Number(v))} />
          <button type="button" aria-pressed={value.waterResistant} className="chip" onClick={() => set('waterResistant', !value.waterResistant)}>
            Water resistant{guess('waterResistant') && ' (AI guess)'}
          </button>
          <MultiChoice label="Seasons" hint={guess('seasons') ?? 'None means all year'} options={seasonOptions} value={value.seasons} onChange={(v) => set('seasons', v)} />
          <MultiChoice label="Occasions" hint={guess('occasions') ?? 'None means any'} options={occasionOptions} value={value.occasions} onChange={(v) => set('occasions', v)} />
          <OptionalChoice label="Pattern" hint={guess('pattern')} options={patternOptions} value={value.pattern} onChange={(v) => set('pattern', v)} />
          <MultiChoice label="Material" hint={guess('materials')} options={materialOptions} value={value.materials} onChange={(v) => set('materials', v)} />
          <OptionalChoice label="Fit" hint={guess('fit')} options={fitOptions} value={value.fit} onChange={(v) => set('fit', v)} />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Brand" hint={guess('brand')} maxLength={80} value={value.brand} onValue={(v) => set('brand', v)} />
            <TextField label="Size" hint={guess('size')} maxLength={40} value={value.size} onValue={(v) => set('size', v)} />
          </div>
          <Tags hint={guess('tags')} value={value.tags} onChange={(v) => set('tags', v)} />
        </div>
      )}
    </div>
  );
}

function Tags({ value, hint, onChange }: { value: string[]; hint?: string; onChange(tags: string[]): void }) {
  const [text, setText] = useState('');
  const add = () => {
    const tag = text.trim().toLowerCase().slice(0, 40);
    if (tag && !value.includes(tag) && value.length < 40) onChange([...value, tag]);
    setText('');
  };
  return (
    <div className="space-y-2">
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <TextField
            label="Tags"
            hint={hint}
            maxLength={40}
            value={text}
            onValue={setText}
            onBlur={add}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                add();
              }
            }}
          />
        </div>
        <Button onClick={add}>Add</Button>
      </div>
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {value.map((tag) => (
            <li key={tag}>
              <button type="button" className="chip" aria-label={`Remove tag ${tag}`} onClick={() => onChange(value.filter((t) => t !== tag))}>
                {tag}
                <X aria-hidden size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

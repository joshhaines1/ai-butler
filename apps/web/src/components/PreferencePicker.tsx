import { Pin } from 'lucide-react';
import type { Garment } from '@butler/domain/schemas';
import { preferenceOf } from '@butler/domain/preference';
import { preferenceOptions } from '@/lib/options';
import { ChoiceField, cx } from './ui';

export function PreferencePicker({ preference, pinned, onChange }: {
  preference: Garment['preference'];
  pinned: boolean;
  onChange(patch: { preference?: Garment['preference']; pinned?: boolean }): void;
}) {
  return (
    <div className="space-y-4">
      <ChoiceField
        label="How often should I pick this?"
        options={preferenceOptions}
        value={preference.level}
        onChange={(level) => onChange({ preference: preferenceOf(level) })}
      />
      <button
        type="button"
        aria-pressed={pinned}
        onClick={() => onChange({ pinned: !pinned })}
        className="flex min-h-11 w-full items-center gap-3 rounded-xl bg-soft px-3.5 py-2.5 text-left"
      >
        <Pin aria-hidden size={18} className="shrink-0" fill={pinned ? 'currentColor' : 'none'} />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">{pinned ? 'Pinned for your next outfit' : 'Pin for my next outfit'}</span>
          <span className="block text-xs text-muted">
            {pinned && preference.level === 'never' ? '“Never” wins over a pin, so this won’t be picked.' : 'Clears once you wear it.'}
          </span>
        </span>
        <span aria-hidden className={cx('flex h-7 w-12 shrink-0 items-center rounded-full border px-0.5', pinned ? 'border-primary bg-primary' : 'border-control bg-surface')}>
          <span className={cx('size-5 rounded-full transition-[translate] duration-150 ease-out motion-reduce:transition-none', pinned ? 'translate-x-5 bg-on-primary' : 'bg-control')} />
        </span>
      </button>
    </div>
  );
}

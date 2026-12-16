import { Pin } from 'lucide-react';
import type { Garment } from '@/domain/schemas';
import { preferenceOf } from '@/domain/preference';
import { preferenceOptions } from '@/lib/options';
import { Choice, cx } from './ui';

export function PreferencePicker({ preference, pinned, onChange }: {
  preference: Garment['preference'];
  pinned: boolean;
  onChange(patch: { preference?: Garment['preference']; pinned?: boolean }): void;
}) {
  return (
    <div className="space-y-4">
      <Choice
        label="How often should I pick this?"
        options={preferenceOptions}
        value={preference.level}
        onChange={(level) => onChange({ preference: preferenceOf(level) })}
      />
      <button
        type="button"
        aria-pressed={pinned}
        onClick={() => onChange({ pinned: !pinned })}
        className={cx(
          'flex min-h-11 w-full items-center gap-3 rounded-2xl border px-4 py-2.5 text-left',
          pinned ? 'border-coral bg-coral text-graphite' : 'border-control hover:bg-soft',
        )}
      >
        <Pin aria-hidden size={18} fill={pinned ? 'currentColor' : 'none'} />
        <span>
          <span className="block text-sm font-semibold">{pinned ? 'Pinned for your next outfit' : 'Pin for my next outfit'}</span>
          <span className="block text-xs">
            {pinned && preference.level === 'never' ? '“Never” wins over a pin, so this won’t be picked.' : 'Clears once you wear it.'}
          </span>
        </span>
      </button>
    </div>
  );
}

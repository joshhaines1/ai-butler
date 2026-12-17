import type { Profile } from '@butler/domain/schemas';
import { colorOptions, fitOptions } from '@/lib/options';
import { CitySearch } from './CitySearch';
import { Button, Choice, ChoiceField, MultiField, OptionalField, TextArea, TextField } from './ui';

interface Props {
  value: Profile;
  change(patch: Partial<Profile>): void;
}

export function AboutFields({ value, change }: Props) {
  return (
    <div className="space-y-5">
      <TextField label="Your name" autoComplete="given-name" maxLength={60} value={value.name} onValue={(name) => change({ name })} />
      <TextField
        label="What should your butler call you?"
        hint="A nickname, “sir”, “madam”, “boss”… Leave blank to use your name."
        maxLength={60}
        value={value.addressAs}
        onValue={(addressAs) => change({ addressAs })}
      />
    </div>
  );
}

export function StyleFields({ value, change }: Props) {
  return (
    <div className="space-y-5">
      <TextArea
        label="Your style, in a few words"
        placeholder="Relaxed but put together. I avoid logos."
        maxLength={1000}
        value={value.style}
        onValue={(style) => change({ style })}
      />
      <div className="grid grid-cols-3 items-end gap-2">
        {([['top', 'Top size'], ['bottom', 'Bottom size'], ['shoe', 'Shoe size']] as const).map(([key, label]) => (
          <TextField key={key} label={label} maxLength={40} value={value.sizes[key]} onValue={(size) => change({ sizes: { ...value.sizes, [key]: size } })} />
        ))}
      </div>
      <OptionalField label="Preferred fit" options={fitOptions} value={value.fit} onChange={(fit) => change({ fit })} />
      <MultiField
        empty="No preference"
        label="Colors you like"
        options={colorOptions}
        value={value.likedColors}
        onChange={(liked) => change({ likedColors: liked, avoidedColors: value.avoidedColors.filter((c) => !liked.includes(c)) })}
      />
      <MultiField
        empty="None"
        label="Colors to avoid"
        options={colorOptions}
        value={value.avoidedColors}
        onChange={(avoided) => change({ avoidedColors: avoided, likedColors: value.likedColors.filter((c) => !avoided.includes(c)) })}
      />
    </div>
  );
}

export function ComfortFields({ value, change }: Props) {
  return (
    <div className="space-y-5">
      <ChoiceField
        label="Do you run hot or cold?"
        options={[{ value: 'runs_cold', label: 'I run cold' }, { value: 'neutral', label: 'Neither' }, { value: 'runs_hot', label: 'I run hot' }]}
        value={value.temperatureTendency}
        onChange={(temperatureTendency) => change({ temperatureTendency })}
      />
      <Choice segmented label="Temperature units" options={[{ value: 'F', label: '°F' }, { value: 'C', label: '°C' }]} value={value.units} onChange={(units) => change({ units })} />
      {value.home && (
        <p className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-soft py-1.5 pr-1.5 pl-4 text-sm">
          <span>Home: <strong>{value.home.name}</strong></span>
          <Button variant="ghost" onClick={() => change({ home: null })}>Remove</Button>
        </p>
      )}
      <CitySearch label={value.home ? 'Change home city' : 'Home city'} onPick={(home) => change({ home })} />
      <p className="text-xs leading-relaxed text-muted">
        For weather, only the city you search for or a location rounded to about 11 km is sent to Open-Meteo.
      </p>
    </div>
  );
}

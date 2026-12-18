import { useQuery } from '@tanstack/react-query';
import { Plus, RefreshCw, Sparkles, WashingMachine } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useDrafts, useGarments, useProfile } from '@/app/data';
import { useUser } from '@/app/session';
import { PhotoRow } from '@/components/PhotoRow';
import { SampleButton } from '@/components/SampleButton';
import { Button, ChoiceField, Empty, Loading, Notice, PageHeader, TextArea, TextField, buttonClass } from '@/components/ui';
import { isEligible } from '@butler/domain/garments';
import type { OutfitContext, Profile } from '@butler/domain/schemas';
import { humanize } from '@butler/domain/vocab';
import { longDate, plural, shortTime, toLocalInput, wallTimeIn } from '@/lib/format';
import { occasionOptions } from '@/lib/options';
import { services } from '@/services';
import { OutfitCard } from './OutfitCard';
import { ReadyToWear } from './ReadyToWear';
import { useNow, useTodayState, type Result, type ShownOutfit } from './state';
import { useButler } from './useButler';
import { WeatherPanel } from './WeatherPanel';
import blueSneaker from '@/images/blue-sneaker.webp';
import denimShorts from '@/images/denim-shorts.webp';
import greyLinenShirt from '@/images/grey-linen-shirt.webp';

const EMPTY_PHOTOS = [greyLinenShirt, denimShorts, blueSneaker];

function greeting(profile: Profile, now: Date) {
  const hour = now.getHours();
  const time = hour < 4 ? 'evening' : hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
  const name = profile.addressAs.trim() || profile.name.trim();
  return `Good ${time}${name ? `, ${name}` : ''}`;
}

export function TodayPage() {
  const { data: profile } = useProfile();
  const { data: garments } = useGarments();
  if (!profile || !garments) return <Loading />;
  return <Today profile={profile} />;
}

function Today({ profile }: { profile: Profile }) {
  const { user, api } = useUser();
  const { data: garments = [] } = useGarments();
  const { data: drafts = [] } = useDrafts();
  const { state, update, updateResult } = useTodayState(user.id);
  const now = useNow();
  const butler = useButler();
  const resultsHeading = useRef<HTMLHeadingElement>(null);
  const scrollToResults = useRef(false);
  // Outfits are laid out when they arrive, not each time you come back to this screen.
  const [fresh, setFresh] = useState(false);

  const place = state.place ?? profile.home;

  const forecast = useQuery({
    queryKey: ['weather', place?.latitude, place?.longitude],
    queryFn: ({ signal }) => services.weather.forecast(place!, signal),
    enabled: !!place && !state.manualWeather,
    staleTime: 30 * 60_000,
    retry: 1,
  });
  // "Now" means the time where you're going, which may be in another zone.
  const localDateTime = state.when ?? (forecast.data ? wallTimeIn(now, forecast.data.timeZone) : toLocalInput(now));
  const date = localDateTime.slice(0, 10);
  const time = localDateTime.slice(11);
  const hourly = forecast.data?.hours[`${localDateTime.slice(0, 13)}:00`] ?? null;
  const weather = state.manualWeather ?? hourly;
  const weatherStatus = !place ? 'no-place'
    : forecast.data ? (hourly ? 'ready' : 'out-of-range')
    : forecast.isError ? 'error'
    : 'loading';

  useEffect(() => {
    if (!scrollToResults.current || !resultsHeading.current) return;
    scrollToResults.current = false;
    resultsHeading.current.focus({ preventScroll: true });
    // Wide screens show the outfits beside the planner, so there's only a need to scroll if they're off screen.
    const block = window.matchMedia('(min-width: 1024px)').matches ? 'nearest' : 'start';
    resultsHeading.current.scrollIntoView({ block, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [state.result]);

  function ask(previous?: Result) {
    const context: OutfitContext = previous?.context ?? { occasion: state.occasion, note: state.note.trim(), localDateTime, weather };
    const timeZone = previous?.timeZone ?? forecast.data?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
    const latitude = previous ? previous.latitude : (place?.latitude ?? null);
    const shown = previous?.shown ?? [];
    const isNow = previous?.isNow ?? state.when === null;

    butler.mutate({ context, timeZone, latitude, exclude: shown }, {
      onSuccess: ({ outfits, missing }) => {
        scrollToResults.current = true;
        setFresh(true);
        updateResult({
          context, timeZone, isNow, latitude, outfits, missing,
          shown: [...shown, ...outfits.map((o) => o.items.map((item) => item.garmentId))],
        });
      },
    });
  }

  const changeOutfit = (next: ShownOutfit) =>
    updateResult((current) => current && {
      ...current,
      outfits: current.outfits.map((o) => (o.id === next.id ? next : o)),
      shown: [...current.shown, next.items.map((item) => item.garmentId)],
    });
  const removeOutfit = (id: string) =>
    updateResult((current) => current && { ...current, outfits: current.outfits.filter((o) => o.id !== id) });
  const restoreOutfit = (outfit: ShownOutfit, index: number) =>
    updateResult((current) => current && { ...current, outfits: current.outfits.toSpliced(index, 0, outfit) });

  const header = <PageHeader title={greeting(profile, now)} sub={longDate(now)} />;
  const waiting = drafts.length > 0 && (
    <Notice className="mb-5">
      {plural(drafts.length, 'photo')} still to tag.{' '}
      <Link to="/add" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">Finish adding</Link>
    </Notice>
  );

  if (!garments.length) {
    return (
      <>
        {header}
        {waiting}
        <Empty
          art={<PhotoRow photos={EMPTY_PHOTOS} className="h-full" />}
          title="Let’s fill your closet"
          actions={
            <>
              <Link to="/add" className={buttonClass('primary')}><Plus size={18} />Add clothes</Link>
              <SampleButton />
            </>
          }
        >
          I can dress you once I know what you own. A top, a bottom and a pair of shoes is enough to start.
        </Empty>
      </>
    );
  }

  const noneAvailable = !garments.some(isEligible);
  const { result } = state;

  return (
    <>
      {header}
      {waiting}

      <div className="grid items-start gap-8 lg:grid-cols-[352px_minmax(0,1fr)] lg:gap-10">
        <div className="card min-w-0 overflow-hidden">
          <WeatherPanel
            weather={weather}
            status={weatherStatus}
            place={place}
            units={profile.units}
            manual={!!state.manualWeather}
            onPlace={(next) => update({ place: next, manualWeather: null })}
            onManual={(manualWeather) => update({ manualWeather })}
            onRetry={() => void forecast.refetch()}
          />

          <form
            className="space-y-3 p-4 pt-3 md:space-y-3.5 md:p-5"
            onSubmit={(event) => {
              event.preventDefault();
              ask();
            }}
          >
            <div className="grid grid-cols-2 gap-2">
              <ChoiceField label="Occasion" options={occasionOptions} value={state.occasion} onChange={(occasion) => update({ occasion })} />
              <ChoiceField
                label="When"
                options={[{ value: 'now', label: 'Now' }, { value: 'later', label: 'Choose…' }]}
                value={state.when === null ? 'now' : 'later'}
                onChange={(value) => update({ when: value === 'now' ? null : toLocalInput(now) })}
              />
            </div>
            {state.when !== null && (
              <div className="grid grid-cols-2 gap-2">
                <TextField label="Date" type="date" required value={date} onValue={(v) => v && update({ when: `${v}T${time}` })} />
                <TextField label="Time" type="time" required value={time} onValue={(v) => v && update({ when: `${date}T${v.slice(0, 5)}` })} />
              </div>
            )}
            <TextArea
              label="Anything else?"
              placeholder="Client lunch, lots of walking"
              rows={1}
              maxLength={500}
              aria-describedby={api.butler.isDemo ? 'note-limit' : undefined}
              value={state.note}
              onValue={(note) => update({ note })}
            />
            <Button type="submit" variant="primary" className="min-h-13 w-full text-base" disabled={butler.isPending || noneAvailable}>
              <Sparkles size={19} />
              {butler.isPending ? 'Laying out options…' : 'Dress me'}
            </Button>
            {api.butler.isDemo && (
              <p id="note-limit" className="text-xs text-muted">The demo butler can’t read notes yet. Your cloud agent will receive them.</p>
            )}
            {noneAvailable && (
              <Notice role="status">
                <WashingMachine aria-hidden size={16} className="mr-2 inline" />
                Nothing is available: it’s all in the wash, stored away or set to Never.{' '}
                <Link to="/laundry" className="font-semibold underline">Check laundry</Link>
              </Notice>
            )}
          </form>
          <p className="border-t border-line px-4 py-1 text-sm md:px-5">
            Going away?{' '}
            <Link to="/looks/trips/new" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">Plan a trip</Link>
          </p>
        </div>

        {result ? (
          <section aria-labelledby="results-title" className="min-w-0">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 id="results-title" ref={resultsHeading} tabIndex={-1} className="display scroll-mt-4 text-[26px] leading-8 outline-none md:scroll-mt-12">
                  {result.outfits.length ? 'For your consideration' : 'I couldn’t put an outfit together'}
                </h2>
                <p className="mt-1 text-sm text-muted">
                  {humanize(result.context.occasion)} · {longDate(new Date(result.context.localDateTime))}, {shortTime(new Date(result.context.localDateTime))}
                  {api.butler.isDemo && (
                    <span className="ml-2 inline-block rounded-full bg-soft px-2 text-xs leading-5">Demo butler</span>
                  )}
                </p>
              </div>
              {result.outfits.length > 0 && (
                <Button disabled={butler.isPending} onClick={() => ask(result)}>
                  <RefreshCw size={16} />
                  Show others
                </Button>
              )}
            </div>

            {result.missing.length > 0 && (
              <Notice className="mb-3">
                <p className="font-semibold">What’s missing</p>
                <ul className="list-disc pl-5">
                  {result.missing.map((item) => <li key={item}>{item}</li>)}
                </ul>
                <Link to="/add" className="inline-flex min-h-11 items-center font-semibold underline">Add clothes</Link>
              </Notice>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              {result.outfits.map((outfit, index) => (
                <OutfitCard
                  key={outfit.id}
                  outfit={outfit}
                  result={result}
                  lead={index === 0}
                  animate={fresh}
                  onChange={changeOutfit}
                  onReject={() => removeOutfit(outfit.id)}
                  onRestore={() => restoreOutfit(outfit, index)}
                />
              ))}
            </div>
          </section>
        ) : (
          <ReadyToWear garments={garments} />
        )}
      </div>
    </>
  );
}

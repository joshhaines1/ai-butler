import { Camera, Check, CheckCheck, Copy, ImagePlus, LoaderCircle, Trash2 } from 'lucide-react';
import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { Link } from 'react-router';
import { useAction, useDrafts } from '@/app/data';
import { useUser } from '@/app/session';
import { garmentMerge, useAutosave } from '@/app/useAutosave';
import { GarmentForm } from '@/components/GarmentForm';
import { Photo } from '@/components/Photo';
import { PreferencePicker } from '@/components/PreferencePicker';
import { useToast } from '@/components/toast';
import { Button, Confirm, Loading, MultiChoice, Notice, PageHeader, Sheet, cx } from '@/components/ui';
import { COPYABLE, type CopyKey } from '@/domain/batch';
import { displayName } from '@/domain/garments';
import type { Draft, DraftPatch } from '@/domain/schemas';
import { humanize } from '@/domain/vocab';
import { plural } from '@/lib/format';
import { AnalysisStatus } from './AnalysisStatus';
import { useUploads } from './uploads';

export function AddPage() {
  const { data: drafts } = useDrafts();
  const [selected, setSelected] = useState<string | null>(null);
  const { progress, failures, clearFailures } = useUploads();
  const toast = useToast();
  const { api } = useUser();
  const commitTagged = useAction(async (api, ids: string[]) => {
    for (const id of ids) await api.drafts.commit(id);
  });

  if (!drafts) return <Loading />;
  const current = drafts.find((d) => d.id === selected) ?? drafts[0];
  const tagged = drafts.filter((d) => d.category && !(api.tagger.available && d.analysis.status === 'pending'));

  return (
    <>
      <PageHeader
        title="Add clothes"
        sub={drafts.length
          ? `${plural(drafts.length, 'photo')} waiting. Your place is saved if you leave.`
          : 'One piece per photo works best. Lay it flat or hang it against a plain background.'}
        actions={tagged.length > 1 && (
          <Button
            disabled={commitTagged.isPending}
            onClick={() => commitTagged.mutate(tagged.map((d) => d.id), { onSuccess: () => toast(`${plural(tagged.length, 'piece')} added to your closet.`) })}
          >
            <CheckCheck size={18} />
            Save all {tagged.length} tagged
          </Button>
        )}
      />

      <Capture compact={drafts.length > 0} />

      {progress && (
        <Notice role="status" className="mt-4">
          Preparing photo {Math.min(progress.done + 1, progress.total)} of {progress.total}. You can start tagging.
        </Notice>
      )}
      {failures.length > 0 && (
        <Notice role="alert" className="mt-4">
          <p className="font-semibold">{plural(failures.length, 'photo')} couldn’t be added.</p>
          <ul className="mt-1 max-h-40 list-disc overflow-y-auto pl-5">
            {failures.map((failure, i) => (
              <li key={i} className="break-words">{failure.name}: {failure.message}</li>
            ))}
          </ul>
          <button type="button" className="min-h-11 font-semibold underline" onClick={clearFailures}>Dismiss</button>
        </Notice>
      )}

      {current && <DraftEditor key={current.id} draft={current} drafts={drafts} onSelect={setSelected} />}

      {!current && !progress && (
        <p className="mt-6 text-center text-sm">
          <Link to="/closet" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">Go to your closet</Link>
        </p>
      )}
    </>
  );
}

function Capture({ compact }: { compact: boolean }) {
  const { add } = useUploads();
  const camera = useRef<HTMLInputElement>(null);
  const library = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    add([...(event.target.files ?? [])]);
    event.target.value = '';
  };
  const drop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    add([...event.dataTransfer.files]);
  };

  return (
    <div
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={drop}
      className={cx(
        'rounded-3xl border border-dashed text-center',
        compact ? 'p-2' : 'px-5 py-12 md:py-20',
        over ? 'border-ink bg-panel' : 'border-control bg-soft',
      )}
    >
      <div className={compact ? 'grid grid-cols-2 gap-2 sm:flex sm:justify-center' : 'flex flex-wrap justify-center gap-2'}>
        {/* A file input with capture, because getUserMedia needs HTTPS. */}
        <Button variant={compact ? 'secondary' : 'primary'} className={compact ? 'px-2 whitespace-nowrap' : undefined} onClick={() => camera.current?.click()}>
          <Camera size={18} />
          Take a photo
        </Button>
        <Button className={compact ? 'px-2 whitespace-nowrap' : undefined} onClick={() => library.current?.click()}>
          <ImagePlus size={18} />
          Choose photos
        </Button>
      </div>
      {!compact && (
        <p className="mt-4 text-sm text-muted">
          <span className="hidden md:inline">Or drop a whole folder’s worth here. </span>
          You can select as many as you like.
        </p>
      )}
      <input ref={camera} data-testid="camera-input" aria-label="Take a photo" type="file" accept="image/*" capture="environment" hidden onChange={pick} />
      <input ref={library} data-testid="library-input" aria-label="Choose photos" type="file" accept="image/*,.heic,.heif" multiple hidden onChange={pick} />
    </div>
  );
}

function DraftEditor({ draft, drafts, onSelect }: { draft: Draft; drafts: Draft[]; onSelect(id: string | null): void }) {
  const { api } = useUser();
  const toast = useToast();
  const { value, change, flush } = useAutosave<Draft>(
    draft,
    (patch) => api.drafts.update([draft.id], patch as DraftPatch),
    garmentMerge<Draft>(),
  );
  const analyzing = (item: Draft) => api.tagger.available && item.analysis.status === 'pending';
  // Don't save out from under a guess, unless the user has already said what this is.
  const canSave = !!value.category && (!analyzing(value) || value.fieldSource.category === 'user');
  const [copying, setCopying] = useState(false);
  const index = drafts.findIndex((d) => d.id === draft.id);
  const next = drafts[index + 1] ?? drafts.find((d) => d.id !== draft.id);

  const commit = useAction(async (services) => {
    if (!(await flush())) throw new Error('Your edits didn’t save, so this piece is still in the queue.');
    await services.drafts.commit(draft.id);
  });
  const discard = useAction((services) => services.drafts.discard(draft.id));

  const moveOn = () => {
    onSelect(next?.id ?? null);
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="mt-2 md:mt-5">
      <ul aria-label="Photo queue" className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 py-1.5">
        {drafts.map((item, i) => {
          const active = item.id === draft.id;
          const tagged = active ? value.category : item.category;
          const busy = analyzing(item);
          return (
            <li key={item.id} className="shrink-0">
              <button
                type="button"
                aria-label={`Photo ${i + 1}${busy ? ', analyzing' : tagged ? ', tagged' : ''}`}
                aria-current={active ? 'true' : undefined}
                onClick={async () => {
                  if (await flush()) onSelect(item.id);
                }}
                className={cx('relative block h-16 w-[52px] md:h-20 md:w-16 overflow-hidden rounded-xl border', active ? 'border-ink ring-2 ring-ink' : 'border-line')}
              >
                <Photo id={item.imageId} className="size-full" />
                {busy && (
                  <span className="absolute right-1 bottom-1 flex size-5 items-center justify-center rounded-full bg-mist text-graphite">
                    <LoaderCircle aria-hidden size={13} className="animate-spin" />
                  </span>
                )}
                {!busy && tagged && (
                  <span className="absolute right-1 bottom-1 flex size-5 items-center justify-center rounded-full bg-coral text-graphite">
                    <Check aria-hidden size={13} />
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>

      <div className="mt-2 grid items-start gap-3 md:mt-4 md:gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-10">
        {/* Short on phones, so the description is on screen without scrolling. */}
        <Photo
          id={draft.imageId}
          size="full"
          fit="contain"
          alt={`Photo ${index + 1} of ${drafts.length}`}
          className="h-[19dvh] w-full md:h-[38dvh] rounded-3xl border border-line lg:sticky lg:top-6 lg:h-[60dvh]"
        />
        <div className="min-w-0 space-y-6">
          <GarmentForm
            imageId={draft.imageId}
            value={value}
            onChange={(patch) => change(patch as Partial<Draft>)}
            belowDescription={<AnalysisStatus draft={value} flush={flush} />}
          />
          <div className="border-t border-line pt-5">
            <PreferencePicker preference={value.preference} pinned={value.pinned} onChange={change} />
          </div>
          <Confirm
            trigger={<Button variant="ghost" className="text-danger"><Trash2 size={17} />Discard this photo</Button>}
            title="Discard this photo?"
            description="It will be removed from the queue. The original on your device is untouched."
            action="Discard"
            onConfirm={() => discard.mutate(undefined, { onSuccess: moveOn })}
          />
        </div>
      </div>

      <div className="sticky bottom-[calc(68px+env(safe-area-inset-bottom))] z-20 -mx-4 mt-6 flex items-center gap-2 border-t border-line bg-bg px-4 py-3 md:bottom-0 md:mx-0 md:px-0">
        <p className="hidden flex-1 text-sm text-muted sm:block">
          {analyzing(value) && !canSave ? 'Analyzing. Or choose a category yourself.'
            : value.category ? `${index + 1} of ${drafts.length}: ${displayName(value)}`
            : 'Choose a category to save.'}
        </p>
        {drafts.length > 1 && (
          <Button disabled={!value.category} onClick={async () => { if (await flush()) setCopying(true); }}>
            <Copy size={17} />
            Apply to the rest
          </Button>
        )}
        <Button
          variant="primary"
          className="flex-1 sm:flex-none"
          disabled={!canSave || commit.isPending}
          onClick={() => commit.mutate(undefined, {
            onSuccess: () => {
              if (!next) toast('That’s all of them. They’re in your closet.');
              moveOn();
            },
          })}
        >
          {next ? 'Save & next' : 'Save'}
        </Button>
      </div>

      {copying && <CopySheet source={value} others={drafts.filter((d) => d.id !== draft.id)} onClose={() => setCopying(false)} />}
    </div>
  );
}

const copyLabel = (key: CopyKey) =>
  key === 'subcategory' ? 'Type' : key === 'waterResistant' ? 'Water resistant' : humanize(key);

function CopySheet({ source, others, onClose }: { source: Draft; others: Draft[]; onClose(): void }) {
  const toast = useToast();
  // Only the user's own choices. A guess about this photo says nothing about the next one.
  const available = COPYABLE.filter((key) => source.fieldSource[key] === 'user');
  const [keys, setKeys] = useState<CopyKey[]>(available);
  const [replace, setReplace] = useState(false);
  const hasGuesses = others.some(
    (d) => d.analysis.status === 'pending' || COPYABLE.some((key) => d.fieldSource[key] === 'ai'),
  );
  const apply = useAction((api) => api.drafts.copyToOthers(source, keys, replace));

  return (
    <Sheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={`Apply to the other ${plural(others.length, 'photo')}`}
      description="Only details you set yourself can be copied, and anything set by hand on those photos is left alone."
      footer={
        <Button
          variant="primary"
          disabled={!keys.length || apply.isPending}
          onClick={() => apply.mutate(undefined, {
            onSuccess: (count) => {
              toast(count ? `Applied to ${plural(count, 'photo')}.` : 'Nothing to change. Those photos already have their own details.');
              onClose();
            },
          })}
        >
          Apply
        </Button>
      }
    >
      {available.length ? (
        <div className="space-y-5">
          <MultiChoice label="Copy these details" options={available.map((key) => ({ value: key, label: copyLabel(key) }))} value={keys} onChange={setKeys} />
          {hasGuesses && (
            <div className="space-y-2">
              <button type="button" aria-pressed={replace} className="chip" onClick={() => setReplace(!replace)}>
                Replace AI guesses too
              </button>
              <p className="text-xs text-muted">
                {replace ? 'Use this only if all these photos are the same kind of piece.' : 'Guessed details, and photos still being analyzed, are left alone.'}
              </p>
            </div>
          )}
        </div>
      ) : (
        <p className="text-sm">Everything on this photo is a guess so far. Set a detail yourself to copy it.</p>
      )}
    </Sheet>
  );
}

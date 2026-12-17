import { Download, LogOut, Upload } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { useAction, useGarments, useProfile } from '@/app/data';
import { useSession, useUser } from '@/app/session';
import { useAutosave } from '@/app/useAutosave';
import { AboutFields, ComfortFields, StyleFields } from '@/components/ProfileFields';
import { SampleButton } from '@/components/SampleButton';
import { useToast } from '@/components/toast';
import { Button, Choice, Confirm, Loading, PageHeader } from '@/components/ui';
import type { Profile } from '@butler/domain/schemas';
import { plural, toLocalInput } from '@/lib/format';
import { setTheme, useTheme } from '@/lib/theme';
import type { BackupService } from '@/services';

export function SettingsPage() {
  const { data } = useProfile();
  // An import replaces the profile underneath the form, so it remounts afterwards.
  const [version, setVersion] = useState(0);
  if (!data) return <Loading />;
  return (
    <>
      <PageHeader title="Settings" />
      <div className="space-y-8">
        <StyleProfile key={version} profile={data} />
        <Appearance />
        <Data onImported={() => setVersion((v) => v + 1)} />
        <Account />
      </div>
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-3 md:grid-cols-[200px_minmax(0,1fr)] md:gap-6 lg:grid-cols-[352px_minmax(0,1fr)] lg:gap-10">
      <h2 className="display text-xl md:pt-5">{title}</h2>
      <div className="card space-y-5 p-4 md:p-6">{children}</div>
    </section>
  );
}

function StyleProfile({ profile }: { profile: Profile }) {
  const { api } = useUser();
  const { value, change } = useAutosave(profile, (patch) => api.profile.update(patch));
  return (
    <Section title="Style profile">
      <AboutFields value={value} change={change} />
      <StyleFields value={value} change={change} />
      <ComfortFields value={value} change={change} />
    </Section>
  );
}

function Appearance() {
  const theme = useTheme();
  return (
    <Section title="Appearance">
      <Choice
        segmented
        label="Theme"
        options={[{ value: 'system', label: 'Match device' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]}
        value={theme}
        onChange={setTheme}
      />
    </Section>
  );
}

function Data({ onImported }: { onImported(): void }) {
  const toast = useToast();
  const { api } = useUser();
  const { data: garments } = useGarments();
  const removeSamples = useAction((services) => services.closet.removeSamples());
  const hasSamples = garments?.some((g) => g.isSample);

  return (
    <Section title="Your data">
      {api.backup ? (
        <Backup backup={api.backup} onImported={onImported} />
      ) : (
        <p className="text-sm leading-relaxed text-muted">Your closet is saved to your account, on every device you sign in on.</p>
      )}
      {hasSamples ? (
        <Confirm
          trigger={<Button>Remove sample closet</Button>}
          title="Remove the sample closet?"
          description="Sample pieces, and history made only of samples, are deleted. Your own clothes stay."
          action="Remove"
          onConfirm={() => removeSamples.mutate(undefined, { onSuccess: () => toast('Sample closet removed.') })}
        />
      ) : (
        <SampleButton />
      )}
    </Section>
  );
}

/** Export and import, for a closet that lives in this browser. */
function Backup({ backup, onImported }: { backup: BackupService; onImported(): void }) {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const exportData = useAction(() => backup.export());
  const importData = useAction((_, file: File) => backup.import(file));

  function download(blob: Blob) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ai-butler-${toLocalInput(new Date()).slice(0, 10)}.ndjson`;
    document.body.append(link);
    link.click();
    link.remove();
    // Safari needs the URL to outlive the click.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  return (
    <>
      <p className="text-sm leading-relaxed text-muted">
        Your closet is stored only in this browser and doesn’t sync yet. Export it to make a backup, or to move it to
        your phone or computer. Importing merges: newer edits win, and deletions don’t carry over.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button disabled={exportData.isPending} onClick={() => exportData.mutate(undefined, { onSuccess: download })}>
          <Download size={17} />
          {exportData.isPending ? 'Preparing…' : 'Export'}
        </Button>
        <Button disabled={importData.isPending} onClick={() => input.current?.click()}>
          <Upload size={17} />
          {importData.isPending ? 'Importing…' : 'Import'}
        </Button>
        {/* No accept filter: iOS greys out file extensions it doesn't know. */}
        <input
          ref={input}
          data-testid="import-input"
          aria-label="Import a backup"
          type="file"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (!file) return;
            importData.mutate(file, {
              onSuccess: ({ imported, skipped }) => {
                toast(`Imported ${plural(imported, 'piece')}${skipped ? `, ${skipped} already up to date` : ''}.`);
                onImported();
              },
            });
          }}
        />
      </div>
    </>
  );
}

function Account() {
  const { user } = useUser();
  const { signOut } = useSession();
  return (
    <Section title="Account">
      <p className="text-sm break-all text-muted">{user.email} · demo profile on this browser</p>
      <Button onClick={() => void signOut()}>
        <LogOut size={17} />
        Sign out
      </Button>
    </Section>
  );
}

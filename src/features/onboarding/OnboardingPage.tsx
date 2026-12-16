import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useAction, useProfile } from '@/app/data';
import { useUser } from '@/app/session';
import { useAutosave } from '@/app/useAutosave';
import { Brand } from '@/components/Brand';
import { AboutFields, ComfortFields, StyleFields } from '@/components/ProfileFields';
import { Button, Loading } from '@/components/ui';
import type { Profile } from '@/domain/schemas';

const STEPS = [
  { title: 'First, introductions', Fields: AboutFields },
  { title: 'How do you like to dress?', Fields: StyleFields },
  { title: 'Weather and comfort', Fields: ComfortFields },
];

export function OnboardingPage() {
  const { data } = useProfile();
  return data ? <Steps profile={data} /> : <Loading />;
}

function Steps({ profile }: { profile: Profile }) {
  const { api } = useUser();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const { value, change, flush } = useAutosave(profile, (patch) => api.profile.update(patch));
  const finish = useAction(async (services) => {
    if (!(await flush())) throw new Error('Your answers didn’t save. Please try again.');
    await services.profile.update({ onboarded: true });
  });
  const { title, Fields } = STEPS[step]!;
  const last = step === STEPS.length - 1;

  useEffect(() => {
    document.title = `${title} · AI Butler`;
    window.scrollTo({ top: 0 });
    if (step > 0) heading.current?.focus({ preventScroll: true });
  }, [step, title]);

  const done = (to: string) => finish.mutate(undefined, { onSuccess: () => void navigate(to, { replace: true }) });

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col px-5 pt-[calc(16px+env(safe-area-inset-top))] pb-[calc(16px+env(safe-area-inset-bottom))]">
      <div className="flex items-center justify-between">
        <Brand />
        <Button variant="ghost" disabled={finish.isPending} onClick={() => done('/')}>Skip setup</Button>
      </div>
      <p className="mt-8 text-sm text-muted">Step {step + 1} of {STEPS.length}</p>
      <h1 ref={heading} tabIndex={-1} className="mt-1 mb-6 text-3xl font-semibold tracking-tight outline-none">{title}</h1>
      <Fields value={value} change={change} />
      <div className="mt-auto flex justify-between gap-2 pt-8">
        {step > 0 ? <Button variant="ghost" onClick={() => setStep(step - 1)}>Back</Button> : <span />}
        <Button variant="primary" disabled={finish.isPending} onClick={() => (last ? done('/') : setStep(step + 1))}>
          {last ? 'Finish' : 'Continue'}
        </Button>
      </div>
    </main>
  );
}

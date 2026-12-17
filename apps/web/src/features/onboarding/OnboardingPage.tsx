import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useAction, useProfile } from '@/app/data';
import { useUser } from '@/app/session';
import { useAutosave } from '@/app/useAutosave';
import { Brand } from '@/components/Brand';
import { AboutFields, ComfortFields, StyleFields } from '@/components/ProfileFields';
import { Button, Loading, cx } from '@/components/ui';
import type { Profile } from '@butler/domain/schemas';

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
      <div className="mt-6 flex items-center gap-3 md:mt-12">
        <p className="shrink-0 text-sm text-muted">Step {step + 1} of {STEPS.length}</p>
        <div aria-hidden className="flex flex-1 gap-1.5">
          {STEPS.map((item, i) => (
            <span key={item.title} className={cx('h-2 flex-1 rounded-full border', i <= step ? 'border-primary bg-primary' : 'border-control/60')} />
          ))}
        </div>
      </div>
      <h1 ref={heading} tabIndex={-1} className="mt-4 mb-5 text-[28px] leading-9 font-semibold tracking-[-0.02em] outline-none md:text-[36px] md:leading-[44px]">{title}</h1>
      <div className="card p-4 md:p-6">
        <Fields value={value} change={change} />
      </div>
      <div className="flex justify-between gap-2 pt-5">
        {step > 0 ? <Button variant="ghost" onClick={() => setStep(step - 1)}>Back</Button> : <span />}
        <Button variant="primary" className="min-w-36" disabled={finish.isPending} onClick={() => (last ? done('/') : setStep(step + 1))}>
          {last ? 'Finish' : 'Continue'}
        </Button>
      </div>
    </main>
  );
}

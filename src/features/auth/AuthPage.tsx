import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useSession } from '@/app/session';
import { Brand } from '@/components/Brand';
import { Button, Notice, TextField } from '@/components/ui';
import { friendlyError } from '@/lib/errors';

const COPY = {
  in: { title: 'Welcome back', action: 'Sign in', prompt: 'New here?', other: 'Create a profile', to: '/sign-up' },
  up: { title: 'Create your profile', action: 'Create profile', prompt: 'Already have a profile?', other: 'Sign in', to: '/sign-in' },
};

export function AuthPage({ mode }: { mode: 'in' | 'up' }) {
  const session = useSession();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const copy = COPY[mode];

  useEffect(() => {
    document.title = `${copy.action} · AI Butler`;
  }, [copy.action]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await (mode === 'up' ? session.signUp({ name, email, password }) : session.signIn({ email, password }));
    } catch (cause) {
      setError(friendlyError(cause));
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-dvh md:grid-cols-2">
      <div className="flex flex-col justify-between gap-8 bg-mist px-6 pt-[calc(24px+env(safe-area-inset-top))] pb-8 text-graphite md:p-12">
        <Brand />
        <p className="max-w-sm text-3xl leading-tight font-semibold tracking-tight md:text-5xl">
          Dressed for the day, from what you already own.
        </p>
        <p className="hidden text-sm md:block">Your closet, your preferences, the weather and the occasion.</p>
      </div>

      <div className="flex justify-center px-6 py-8 md:items-center md:p-12">
        <form onSubmit={submit} className="w-full max-w-sm space-y-4">
          <h1 className="mb-5 text-2xl font-semibold tracking-tight">{copy.title}</h1>
          {mode === 'up' && <TextField label="Name" required pattern=".*\S.*" maxLength={60} autoComplete="given-name" value={name} onValue={setName} />}
          <TextField label="Email" type="email" required autoComplete="email" value={email} onValue={setEmail} />
          <TextField
            label="Password"
            type="password"
            required
            autoComplete={mode === 'up' ? 'new-password' : 'current-password'}
            value={password}
            onValue={setPassword}
          />
          <Notice>
            <strong>This is a demo sign-in and protects nothing.</strong> Passwords aren’t checked or saved, so don’t use a
            real one. Your profile lives only in this browser.
          </Notice>
          {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
          <Button type="submit" variant="primary" disabled={busy} className="w-full">{copy.action}</Button>
          <p className="text-center text-sm">
            {copy.prompt}{' '}
            <Link to={copy.to} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">{copy.other}</Link>
          </p>
        </form>
      </div>
    </main>
  );
}

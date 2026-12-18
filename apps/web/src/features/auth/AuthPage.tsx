import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useSession } from '@/app/session';
import { Brand } from '@/components/Brand';
import { Button, Notice, TextField } from '@/components/ui';
import blueSneaker from '@/images/blue-sneaker.webp';
import crochetCardigan from '@/images/crochet-cardigan.webp';
import denimShorts from '@/images/denim-shorts.webp';
import greyLinenShirt from '@/images/grey-linen-shirt.webp';
import redBlazer from '@/images/red-blazer.webp';
import rustBomberJacket from '@/images/rust-bomber-jacket.webp';
import { friendlyError } from '@/lib/errors';
import { services } from '@/services';

const COPY = {
  in: { title: 'Welcome back', action: 'Sign in', prompt: 'New here?', other: 'Create a profile', to: '/sign-up' },
  up: { title: 'Create your profile', action: 'Create profile', prompt: 'Already have a profile?', other: 'Sign in', to: '/sign-in' },
};

// Phones show only the first four.
const PHOTOS = [rustBomberJacket, denimShorts, blueSneaker, crochetCardigan, greyLinenShirt, redBlazer];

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
    <main className="grid min-h-dvh content-start md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] md:content-stretch">
      <div className="flex flex-col gap-4 bg-board px-6 pt-[calc(16px+env(safe-area-inset-top))] pb-5 md:gap-8 md:p-12">
        <Brand />
        <div aria-hidden className="grid w-full max-w-lg grid-cols-4 gap-2 self-center md:mt-auto md:grid-cols-3">
          {PHOTOS.map((photo, index) => (
            <img key={photo} src={photo} alt="" className={`aspect-square w-full rounded-xl object-cover ${index < 4 ? '' : 'max-md:hidden'}`} />
          ))}
        </div>
        <p className="max-w-lg text-[22px] md:mb-auto md:w-full md:self-center leading-tight font-semibold tracking-[-0.02em] md:text-[32px] lg:text-[40px]">
          Dress well. Think less.
        </p>
      </div>

      <div className="flex justify-center px-6 py-6 md:items-center md:p-12">
        <form onSubmit={submit} className="w-full max-w-sm space-y-4">
          <h1 className="display mb-5 text-3xl">{copy.title}</h1>
          {mode === 'up' && <TextField label="Name" required pattern=".*\S.*" maxLength={60} autoComplete="given-name" value={name} onValue={setName} />}
          <TextField label="Email" type="email" required autoComplete="email" value={email} onValue={setEmail} />
          <TextField
            label="Password"
            type="password"
            required
            autoComplete={mode === 'up' ? 'new-password' : 'current-password'}
            minLength={mode === 'up' && !services.auth.isDemo ? 8 : undefined}
            value={password}
            onValue={setPassword}
          />
          {services.auth.isDemo && (
            <Notice>
              <strong>This is a demo sign-in and protects nothing.</strong> Passwords aren’t checked or saved, so don’t use
              a real one. Your profile lives only in this browser.
            </Notice>
          )}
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

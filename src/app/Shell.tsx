import { Bookmark, CirclePlus, House, Plus, Settings, Shirt, WashingMachine, type LucideIcon } from 'lucide-react';
import { Link, NavLink, Outlet, ScrollRestoration, useLocation } from 'react-router';
import { Brand } from '@/components/Brand';
import { cx } from '@/components/ui';
import { plural } from '@/lib/format';
import { UploadProvider } from '@/features/add/UploadProvider';
import { useUploads } from '@/features/add/uploads';
import { WearProvider } from '@/features/looks/WearProvider';

const NAV: [string, string, LucideIcon][] = [
  ['/', 'Today', House],
  ['/closet', 'Closet', Shirt],
  ['/add', 'Add', CirclePlus],
  ['/laundry', 'Laundry', WashingMachine],
  ['/looks', 'Looks', Bookmark],
];

export function Shell() {
  return (
    <UploadProvider>
      <WearProvider>
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-full focus:bg-bg focus:px-4 focus:py-3">
          Skip to content
        </a>
        <Sidebar />
        <header className="flex items-center justify-between px-4 pt-[calc(8px+env(safe-area-inset-top))] pb-2 md:hidden">
          <Link to="/" aria-label="AI Butler home" className="flex min-h-11 items-center"><Brand /></Link>
          <Link to="/settings" aria-label="Settings" className="flex size-11 items-center justify-center rounded-full"><Settings size={22} /></Link>
        </header>
        {/* clip, not hidden, which would break the sticky action bars. */}
        <main id="main" tabIndex={-1} className="overflow-x-clip outline-none md:pl-60">
          <div className="mx-auto w-full max-w-6xl px-4 pt-3 pb-[calc(92px+env(safe-area-inset-bottom))] md:px-8 md:pt-10 md:pb-10">
            <UploadBanner />
            <Outlet />
          </div>
        </main>
        <TabBar />
        <ScrollRestoration />
      </WearProvider>
    </UploadProvider>
  );
}

function Sidebar() {
  const item = ({ isActive }: { isActive: boolean }) =>
    cx('flex min-h-11 items-center gap-3 rounded-full px-4 text-[15px]', isActive ? 'bg-selected font-semibold' : 'hover:bg-selected/60');
  return (
    <nav aria-label="Main" className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col gap-1 border-r border-line bg-soft p-4 md:flex">
      <Link to="/" aria-label="AI Butler home" className="mb-6 flex min-h-11 items-center px-2"><Brand /></Link>
      {NAV.map(([to, label, Icon]) => (
        <NavLink key={to} to={to} end={to === '/'} className={item}>
          <Icon aria-hidden size={19} />
          {label}
        </NavLink>
      ))}
      <NavLink to="/settings" className={(state) => cx(item(state), 'mt-auto')}>
        <Settings aria-hidden size={19} />
        Settings
      </NavLink>
    </nav>
  );
}

function TabBar() {
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg pb-[env(safe-area-inset-bottom)] md:hidden">
      <ul className="grid h-[67px] grid-cols-5">
        {NAV.map(([to, label, Icon]) => (
          <li key={to}>
            <NavLink
              to={to}
              end={to === '/'}
              className={({ isActive }) => cx('flex h-full flex-col items-center justify-center gap-0.5 text-[11px]', isActive ? 'font-semibold text-ink' : 'text-muted')}
            >
              {({ isActive }) => (
                <>
                  <span
                    className={cx(
                      'flex h-9 items-center justify-center rounded-full',
                      to === '/add' ? 'w-12 bg-coral text-graphite' : cx('w-11', isActive && 'bg-selected'),
                    )}
                  >
                    {to === '/add' ? <Plus aria-hidden size={22} /> : <Icon aria-hidden size={20} />}
                  </span>
                  {label}
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function UploadBanner() {
  const { progress, failures } = useUploads();
  const { pathname } = useLocation();
  if (pathname === '/add' || (!progress && !failures.length)) return null;
  return (
    <Link to="/add" role="status" className="mb-4 flex min-h-11 items-center rounded-2xl bg-panel px-4 text-sm font-medium">
      {progress
        ? `Preparing photos: ${progress.done} of ${progress.total}`
        : `${plural(failures.length, 'photo')} couldn’t be added. See why`}
    </Link>
  );
}

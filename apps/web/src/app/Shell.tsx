import { Bookmark, House, Plus, Settings, Shirt, WashingMachine, type LucideIcon } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { Link, NavLink, Outlet, ScrollRestoration, useLocation } from 'react-router';
import { Brand, Mark } from '@/components/Brand';
import { cx } from '@/components/ui';
import { plural } from '@/lib/format';
import { UploadProvider } from '@/features/add/UploadProvider';
import { useUploads } from '@/features/add/uploads';
import { WearProvider } from '@/features/looks/WearProvider';
import { services } from '@/services';

const NAV: [string, string, LucideIcon][] = [
  ['/', 'Today', House],
  ['/closet', 'Closet', Shirt],
  ['/add', 'Add', Plus],
  ['/laundry', 'Laundry', WashingMachine],
  ['/looks', 'Looks', Bookmark],
];

// Ink is for actions, so where you are is shown with a soft fill instead.
const SPOT = 'bg-board font-semibold text-ink';

export function Shell() {
  return (
    <UploadProvider>
      <WearProvider>
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-[10px] focus:bg-surface focus:px-4 focus:py-3">
          Skip to content
        </a>
        <Rail />
        <div className="relative md:pl-(--rail)">
          {/* No phone title bar: each screen's own title is the bar. */}
          <header className="absolute top-[calc(14px+env(safe-area-inset-top))] right-2 z-20 md:hidden">
            <Link to="/settings" aria-label="Settings" className="press flex size-11 items-center justify-center rounded-[10px] hover:bg-soft">
              <Settings size={22} strokeWidth={1.75} />
            </Link>
          </header>
          {/* clip, not hidden, which would break the sticky action bars. */}
          <main id="main" tabIndex={-1} className="overflow-x-clip outline-none">
            <div className="mx-auto w-full max-w-[1120px] px-5 pt-[calc(16px+env(safe-area-inset-top))] pb-[calc(var(--tabbar)+24px+env(safe-area-inset-bottom))] md:pr-[max(40px,env(safe-area-inset-right))] md:pl-10 md:pt-[calc(48px+env(safe-area-inset-top))] md:pb-14">
              <OfflineBanner />
              <UploadBanner />
              <Outlet />
            </div>
          </main>
        </div>
        <TabBar />
        <ScrollRestoration />
      </WearProvider>
    </UploadProvider>
  );
}

/** From 768px: a rail of icons with their names beneath. From 1280px it opens into a sidebar. */
function Rail() {
  return (
    <nav
      aria-label="Main"
      className="fixed inset-y-0 left-0 z-30 hidden w-(--rail) flex-col border-r border-line bg-bg pt-[calc(20px+env(safe-area-inset-top))] pb-[calc(16px+env(safe-area-inset-bottom))] pl-[env(safe-area-inset-left)] md:flex"
    >
      <Link to="/" aria-label="AI Butler home" className="mx-auto flex min-h-11 min-w-11 items-center justify-center xl:mx-6 xl:justify-start">
        <span className="xl:hidden"><Mark size={36} /></span>
        <span className="hidden xl:inline"><Brand /></span>
      </Link>
      <NavLink
        to="/add"
        className={({ isActive }) =>
          cx(
            'press mx-auto mt-8 flex size-12 items-center justify-center gap-2 rounded-xl bg-primary text-[15px] font-medium text-on-primary hover:bg-primary-hover xl:mx-5 xl:h-11 xl:w-auto',
            isActive && 'ring-2 ring-ink ring-offset-2 ring-offset-bg',
          )}
      >
        <Plus aria-hidden size={20} />
        <span className="sr-only xl:not-sr-only">Add</span>
      </NavLink>
      <ul className="mt-6 flex flex-col gap-1 px-2 xl:px-3">
        {NAV.filter(([to]) => to !== '/add').map(([to, label, Icon]) => (
          <li key={to}>
            <RailLink to={to} label={label} Icon={Icon} />
          </li>
        ))}
      </ul>
      <div className="mt-auto px-2 xl:px-3">
        <RailLink to="/settings" label="Settings" Icon={Settings} />
      </div>
    </nav>
  );
}

function RailLink({ to, label, Icon }: { to: string; label: string; Icon: LucideIcon }) {
  return (
    <NavLink
      to={to}
      end={to === '/'}
      className={({ isActive }) =>
        cx(
          'flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-[12px] leading-none transition-colors xl:min-h-11 xl:flex-row xl:justify-start xl:gap-3 xl:px-3 xl:text-[15px]',
          isActive ? SPOT : 'text-muted hover:bg-soft hover:text-ink',
        )}
    >
      {({ isActive }) => (
        <>
          <Icon aria-hidden size={20} strokeWidth={isActive ? 2.25 : 1.75} />
          {label}
        </>
      )}
    </NavLink>
  );
}

function TabBar() {
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-sm md:hidden">
      <ul className="grid h-[calc(var(--tabbar)-1px)] grid-cols-5 px-1">
        {NAV.map(([to, label, Icon]) => (
          <li key={to} className="flex">
            <NavLink
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                cx('flex flex-1 flex-col items-center justify-center gap-1 text-[11px] leading-none', isActive ? 'font-semibold text-ink' : 'text-muted')}
            >
              {({ isActive }) =>
                to === '/add' ? (
                  <>
                    <span className={cx('flex h-9 w-12 items-center justify-center rounded-xl bg-primary text-on-primary', isActive && 'ring-2 ring-ink ring-offset-2 ring-offset-bg')}>
                      <Icon aria-hidden size={22} />
                    </span>
                    <span className="sr-only">{label}</span>
                  </>
                ) : (
                  <>
                    <span className={cx('flex h-8 w-14 items-center justify-center rounded-full transition-colors', isActive && 'bg-board')}>
                      <Icon aria-hidden size={20} strokeWidth={isActive ? 2.25 : 1.75} />
                    </span>
                    {label}
                  </>
                )
              }
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

const watchOnline = (onChange: () => void) => {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
};

/** Only when the closet lives on the server. In the browser, everything but weather works offline. */
function OfflineBanner() {
  const online = useSyncExternalStore(watchOnline, () => navigator.onLine, () => true);
  if (online || services.dataLocation !== 'server') return null;
  return (
    <p role="status" className="mr-12 mb-4 flex min-h-11 items-center rounded-xl border border-line bg-surface px-4 text-sm font-medium md:mr-0">
      You’re offline. Changes won’t save until you reconnect.
    </p>
  );
}

function UploadBanner() {
  const { progress, failures } = useUploads();
  const { pathname } = useLocation();
  if (pathname === '/add' || (!progress && !failures.length)) return null;
  return (
    <Link to="/add" role="status" className="mr-12 mb-4 flex min-h-11 items-center rounded-xl border border-line bg-surface px-4 text-sm font-medium hover:border-control md:mr-0">
      {progress
        ? `Preparing photos: ${progress.done} of ${progress.total}`
        : `${plural(failures.length, 'photo')} couldn’t be added. See why`}
    </Link>
  );
}

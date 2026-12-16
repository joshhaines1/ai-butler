import { Bookmark, House, Plus, Settings, Shirt, WashingMachine, type LucideIcon } from 'lucide-react';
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
  ['/add', 'Add', Plus],
  ['/laundry', 'Laundry', WashingMachine],
  ['/looks', 'Looks', Bookmark],
];

// Mist Blue is for actions, so where you are is shown with a line instead.
const UNDERLINE = 'after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full after:bg-ink';

export function Shell() {
  return (
    <UploadProvider>
      <WearProvider>
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-full focus:bg-surface focus:px-4 focus:py-3">
          Skip to content
        </a>
        <TopBar />
        <div className="relative">
          {/* No phone title bar: each screen's own title is the bar. */}
          <header className="absolute top-[calc(12px+env(safe-area-inset-top))] right-2 z-20 md:hidden">
            <Link to="/settings" aria-label="Settings" className="press flex size-11 items-center justify-center rounded-full">
              <Settings size={22} />
            </Link>
          </header>
          {/* clip, not hidden, which would break the sticky action bars. */}
          <main id="main" tabIndex={-1} className="overflow-x-clip outline-none">
            <div className="mx-auto w-full max-w-[1200px] px-4 pt-[calc(12px+env(safe-area-inset-top))] pb-[calc(var(--tabbar)+24px+env(safe-area-inset-bottom))] md:pr-[max(32px,env(safe-area-inset-right))] md:pl-[max(32px,env(safe-area-inset-left))] md:pt-10 md:pb-12">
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

function TopBar() {
  return (
    <nav aria-label="Main" className="sticky top-0 z-30 hidden border-b border-line bg-bg pt-[env(safe-area-inset-top)] md:block">
      <div className="mx-auto flex h-16 max-w-[1200px] items-center gap-1 pr-[max(32px,env(safe-area-inset-right))] pl-[max(32px,env(safe-area-inset-left))]">
        <Link to="/" aria-label="AI Butler home" className="mr-auto flex min-h-11 items-center"><Brand /></Link>
        {NAV.filter(([to]) => to !== '/add').map(([to, label]) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              cx('relative flex min-h-11 items-center rounded-full px-3 text-[15px] lg:px-4', isActive ? cx('font-semibold', UNDERLINE) : 'hover:bg-soft')}
          >
            {label}
          </NavLink>
        ))}
        <NavLink
          to="/add"
          className={({ isActive }) =>
            cx('press ml-3 flex min-h-11 items-center gap-1.5 rounded-full border border-primary-edge bg-primary pr-5 pl-4 text-[15px] font-semibold text-graphite hover:bg-primary-hover', isActive && 'ring-2 ring-ink')}
        >
          <Plus aria-hidden size={18} />
          Add
        </NavLink>
        <NavLink
          to="/settings"
          aria-label="Settings"
          title="Settings"
          className={({ isActive }) => cx('relative -mr-2 flex size-11 items-center justify-center rounded-full', isActive ? UNDERLINE : 'hover:bg-soft')}
        >
          <Settings aria-hidden size={20} />
        </NavLink>
      </div>
    </nav>
  );
}

function TabBar() {
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
      <ul className="grid h-[calc(var(--tabbar)-1px)] grid-cols-5">
        {NAV.map(([to, label, Icon]) => (
          <li key={to}>
            <NavLink
              to={to}
              end={to === '/'}
              className={({ isActive }) => cx('relative flex h-full flex-col items-center justify-center gap-1 text-[11px] leading-none', isActive ? 'font-semibold text-ink' : 'text-muted')}
            >
              {({ isActive }) => (
                <>
                  {isActive && <span aria-hidden className="absolute top-0 h-[3px] w-10 rounded-b-full bg-ink" />}
                  <span
                    className={cx(
                      'flex h-8 w-14 items-center justify-center rounded-full',
                      to === '/add' && 'border border-primary-edge bg-primary text-graphite',
                    )}
                  >
                    <Icon aria-hidden size={to === '/add' ? 22 : 20} strokeWidth={isActive ? 2.5 : 2} />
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
    <Link to="/add" role="status" className="mr-12 mb-4 flex min-h-11 items-center rounded-2xl bg-board px-4 text-sm font-medium md:mr-0">
      {progress
        ? `Preparing photos: ${progress.done} of ${progress.total}`
        : `${plural(failures.length, 'photo')} couldn’t be added. See why`}
    </Link>
  );
}

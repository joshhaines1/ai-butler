import { createBrowserRouter, Link, Navigate, Outlet, useLocation, useRouteError } from 'react-router';
import { isOffline, services } from '@/services';
import { Empty, Loading, PageHeader, buttonClass } from '@/components/ui';
import { AddPage } from '@/features/add/AddPage';
import { AuthPage } from '@/features/auth/AuthPage';
import { ClosetPage } from '@/features/closet/ClosetPage';
import { ItemPage } from '@/features/closet/ItemPage';
import { LaundryPage } from '@/features/laundry/LaundryPage';
import { LooksPage } from '@/features/looks/LooksPage';
import { OnboardingPage } from '@/features/onboarding/OnboardingPage';
import { SettingsPage } from '@/features/settings/SettingsPage';
import { TodayPage } from '@/features/today/TodayPage';
import { NewTripPage } from '@/features/trips/NewTripPage';
import { TripPage } from '@/features/trips/TripPage';
import { useProfile } from './data';
import { useSession } from './session';
import { UserProvider } from './SessionProvider';
import { Shell } from './Shell';

function SignedOutOnly() {
  return useSession().user ? <Navigate to="/" replace /> : <Outlet />;
}

function SignedInOnly() {
  const { user } = useSession();
  if (!user) return <Navigate to="/sign-in" replace />;
  return (
    <UserProvider key={user.id} user={user}>
      <RequireOnboarding />
    </UserProvider>
  );
}

function RequireOnboarding() {
  const { data: profile } = useProfile();
  const { pathname } = useLocation();
  if (!profile) return <Loading />;
  if (!profile.onboarded && pathname !== '/welcome') return <Navigate to="/welcome" replace />;
  return <Outlet />;
}

function NotFound() {
  return (
    <>
      <PageHeader title="Page not found" />
      <Empty title="There’s nothing at this address" actions={<Link to="/" className={buttonClass()}>Back to Today</Link>} />
    </>
  );
}

function Crashed() {
  const error = useRouteError();
  const offline = isOffline(error);
  const where = services.dataLocation === 'server' ? 'safe on our servers' : 'still saved in this browser';
  return (
    <main className="mx-auto max-w-md px-6 py-24 text-center">
      <h1 className="display text-3xl">{offline ? 'Can’t reach the server' : 'Something went wrong'}</h1>
      <p className="mt-2 text-muted">
        {offline ? 'Check your connection, then try again. ' : ''}Your closet is {where}.
      </p>
      <button type="button" className={buttonClass('primary', 'mt-6')} onClick={() => window.location.reload()}>{offline ? 'Try again' : 'Reload'}</button>
    </main>
  );
}

export const router = createBrowserRouter([
  {
    errorElement: <Crashed />,
    children: [
      {
        element: <SignedOutOnly />,
        children: [
          { path: '/sign-in', element: <AuthPage key="in" mode="in" /> },
          { path: '/sign-up', element: <AuthPage key="up" mode="up" /> },
        ],
      },
      {
        element: <SignedInOnly />,
        children: [
          { path: '/welcome', element: <OnboardingPage /> },
          {
            element: <Shell />,
            children: [
              { index: true, element: <TodayPage /> },
              { path: '/closet', element: <ClosetPage /> },
              { path: '/closet/:id', element: <ItemPage /> },
              { path: '/add', element: <AddPage /> },
              { path: '/laundry', element: <LaundryPage /> },
              { path: '/looks', element: <LooksPage /> },
              { path: '/looks/trips/new', element: <NewTripPage /> },
              { path: '/looks/trips/:id', element: <TripPage /> },
              { path: '/settings', element: <SettingsPage /> },
              { path: '*', element: <NotFound /> },
            ],
          },
        ],
      },
    ],
  },
]);

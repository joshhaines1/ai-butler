import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { router } from './app/router';
import { SessionProvider } from './app/SessionProvider';
import { ToastProvider } from './components/ToastProvider';
import { watchInputMode } from './lib/inputMode';
import { watchSystemTheme } from './lib/theme';
import './styles/theme.css';

watchSystemTheme();
watchInputMode();

const client = new QueryClient({
  defaultOptions: {
    // Storage is on the device, so reads and writes must keep working offline.
    queries: { networkMode: 'always', retry: false },
    mutations: { networkMode: 'always' },
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <ToastProvider>
        <SessionProvider>
          <RouterProvider router={router} />
        </SessionProvider>
      </ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
);

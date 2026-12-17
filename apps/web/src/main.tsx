import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { router } from './app/router';
import { SessionProvider } from './app/SessionProvider';
import { ToastProvider } from './components/ToastProvider';
import { watchInputMode } from './lib/inputMode';
import { watchSystemTheme } from './lib/theme';
import { services } from './services';
import './styles/theme.css';

watchSystemTheme();
watchInputMode();

const client = new QueryClient({
  defaultOptions: {
    queries: {
      // In the browser, storage is on the device, so reads keep working offline. On the server,
      // reads wait for the connection to return instead of failing, then catch up by themselves.
      networkMode: services.dataLocation === 'server' ? 'online' : 'always',
      // The API client already retries what is safe to retry.
      retry: false,
    },
    // Writes fail straight away when offline, so the user hears about it instead of waiting.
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

import './index.css';
import './lib/fonts';
import { QueryClientProvider } from '@tanstack/react-query';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from './App';
import { restoreAuth, watchSharedToken } from './lib/auth';
import { queryClient } from './lib/queries';

// On attend de savoir qui est connecté·e (designs du compte ou de ce navigateur) avant d'afficher l'app
restoreAuth().finally(() => {
  watchSharedToken();
  createRoot(document.getElementById('root')!).render(
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>,
  );
});

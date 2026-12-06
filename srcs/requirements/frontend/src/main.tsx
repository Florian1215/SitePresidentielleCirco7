import './index.css';
import { QueryClientProvider } from '@tanstack/react-query';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from './App';
import { restoreAuth } from './lib/auth';
import { queryClient } from './lib/queries';
import { initLang } from './lib/i18n';
import { recordVisit } from './lib/tracker';

// Comptage de la visite (et lien de suivi ?t=…) : avant initLang(), qui retire ?lang= de l'adresse
recordVisit();
initLang();

// Comme l'ancienne application : on attend de savoir qui est connecté·e avant d'afficher le site
// (immédiat sans jeton enregistré).
restoreAuth().finally(() => {
  createRoot(document.getElementById('root')!).render(
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>,
  );
});

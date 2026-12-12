import { Suspense, lazy } from 'react';
import { Route, Routes } from 'react-router';
import Home from './pages/Home';

// L'éditeur (Fabric.js, jsPDF…) est chargé à l'ouverture d'un design seulement
const EditorPage = lazy(() => import('./pages/EditorPage'));

export function App() {
  return (
    <Suspense fallback={<div className="grid h-full place-items-center text-[15px] text-texte">Chargement…</div>}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/design/:id" element={<EditorPage />} />
        <Route path="*" element={<Home />} />
      </Routes>
    </Suspense>
  );
}

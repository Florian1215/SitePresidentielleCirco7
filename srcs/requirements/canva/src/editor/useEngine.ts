import { createContext, useContext, useSyncExternalStore } from 'react';
import type { Engine } from './engine';

export const EngineContext = createContext<Engine | null>(null);

/** Le moteur de l'éditeur ; le composant se redessine à chaque changement (sélection, page, zoom, contenu). */
export function useEngine(): Engine {
  const engine = useContext(EngineContext);
  if (!engine) throw new Error('useEngine hors de l’éditeur');
  useSyncExternalStore(engine.subscribe, engine.getVersion);
  return engine;
}

/** Données glissées depuis les panneaux jusqu'à la page. */
export const DRAG_TYPE = 'application/x-lfi-canva';

export type DragPayload = { type: 'image'; src: string } | { type: 'shape'; shape: string } | { type: 'text'; preset: string };

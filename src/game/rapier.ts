import RAPIER from '@dimforge/rapier3d-compat';

let rapierPromise: Promise<typeof RAPIER> | null = null;

export function getRapier(): Promise<typeof RAPIER> {
  if (!rapierPromise) {
    rapierPromise = RAPIER.init().then(() => RAPIER);
  }
  return rapierPromise;
}

export type RapierModule = typeof RAPIER;


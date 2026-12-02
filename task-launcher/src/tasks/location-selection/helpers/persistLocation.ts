import type { RoarAppkit } from '@levante-framework/firekit';
import type { CoarseLocation } from '@levante-framework/levante-zod';
import { httpsCallable } from 'firebase/functions';
import { taskStore } from '../../../taskStore';

let firekit: RoarAppkit;

export function initLocationPersistence(config: Record<string, any>) {
  firekit = config.firekit;
}

export async function persistLocation(location: CoarseLocation) {
  if (taskStore().demoMode || !location || !firekit) return;

  // The published RoarAppkit has no setUserLocation. Its functions client is already there.
  const functions = firekit.firebaseProject?.functions;
  if (!functions) {
    throw new Error('Firebase functions are not available.');
  }

  const setUserLocation = httpsCallable(functions, 'setUserLocation');
  await setUserLocation({ location });
}

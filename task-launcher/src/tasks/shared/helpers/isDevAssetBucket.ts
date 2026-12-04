import type { RoarAppkit } from '@levante-framework/firekit';

// With a firekit, the Firebase project decides. Without one (the served demo),
// assets come from prod unless `dev` is explicitly true.
export function isDevAssetBucket(firekit: RoarAppkit | null, dev: unknown): boolean {
  if (firekit) {
    return firekit.firebaseProject?.firebaseApp?.options?.projectId === 'hs-levante-admin-dev';
  }
  return dev === true || dev === 'true';
}

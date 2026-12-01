import type { RoarAppkit } from '@levante-framework/firekit';
import { describe, expect, it } from 'vitest';
import { isDevAssetBucket } from './isDevAssetBucket';

function firekitForProject(projectId: string) {
  return {
    firebaseProject: { firebaseApp: { options: { projectId } } },
  } as unknown as RoarAppkit;
}

describe('isDevAssetBucket without a firekit', () => {
  it('uses prod when dev is absent', () => {
    expect(isDevAssetBucket(null, undefined)).toBe(false);
  });

  it('uses dev when dev is true or the string "true"', () => {
    expect(isDevAssetBucket(null, true)).toBe(true);
    expect(isDevAssetBucket(null, 'true')).toBe(true);
  });

  it('uses prod when dev is false or any other value', () => {
    expect(isDevAssetBucket(null, false)).toBe(false);
    expect(isDevAssetBucket(null, 'false')).toBe(false);
    expect(isDevAssetBucket(null, 'yes')).toBe(false);
  });
});

describe('isDevAssetBucket with a firekit', () => {
  it('uses dev on the dev project regardless of dev', () => {
    const firekit = firekitForProject('hs-levante-admin-dev');
    expect(isDevAssetBucket(firekit, undefined)).toBe(true);
    expect(isDevAssetBucket(firekit, false)).toBe(true);
  });

  it('uses prod on the prod project regardless of dev', () => {
    const firekit = firekitForProject('hs-levante-admin-prod');
    expect(isDevAssetBucket(firekit, undefined)).toBe(false);
    expect(isDevAssetBucket(firekit, true)).toBe(false);
    expect(isDevAssetBucket(firekit, 'true')).toBe(false);
  });
});

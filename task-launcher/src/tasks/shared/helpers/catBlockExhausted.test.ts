import { describe, expect, it } from 'vitest';
import { isCatBlockExhausted } from './catBlockExhausted';

describe('isCatBlockExhausted', () => {
  it('is false while the block still has items', () => {
    expect(isCatBlockExhausted({ itemsLeft: 2, hasNextBlock: true, theta: 0, nextBlockThreshold: 1 })).toBe(false);
  });

  it('is false on the last block', () => {
    expect(isCatBlockExhausted({ itemsLeft: 0, hasNextBlock: false, theta: 0, nextBlockThreshold: 1 })).toBe(false);
  });

  it('is false when theta clears the next block', () => {
    expect(isCatBlockExhausted({ itemsLeft: 0, hasNextBlock: true, theta: 1, nextBlockThreshold: 1 })).toBe(false);
  });

  it('is true when the block is empty and theta is below the next block', () => {
    expect(isCatBlockExhausted({ itemsLeft: 0, hasNextBlock: true, theta: 0.4, nextBlockThreshold: 1 })).toBe(true);
  });

  it('is true when there is no threshold to advance on', () => {
    expect(isCatBlockExhausted({ itemsLeft: 0, hasNextBlock: true, theta: 2, nextBlockThreshold: undefined })).toBe(
      true,
    );
  });

  it('is true when the next block threshold is NaN', () => {
    expect(isCatBlockExhausted({ itemsLeft: 0, hasNextBlock: true, theta: 2, nextBlockThreshold: NaN })).toBe(true);
  });
});

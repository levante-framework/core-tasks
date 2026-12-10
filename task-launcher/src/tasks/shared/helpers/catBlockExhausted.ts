/**
 * True when the current adaptive block has no items left and theta does not
 * clear the next block's threshold. A missing threshold cannot advance.
 * The last block is not exhausted: the task can finish normally.
 */
export function isCatBlockExhausted({
  itemsLeft,
  hasNextBlock,
  theta,
  nextBlockThreshold,
}: {
  itemsLeft: number;
  hasNextBlock: boolean;
  theta: number;
  nextBlockThreshold?: number;
}): boolean {
  if (itemsLeft > 0 || !hasNextBlock) return false;
  const canAdvance =
    nextBlockThreshold != null && !Number.isNaN(nextBlockThreshold) && theta >= nextBlockThreshold;
  return !canAdvance;
}

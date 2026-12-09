/**
 * True when the current adaptive block has no items left and theta does not
 * clear the next block's threshold. A missing or zero threshold cannot advance,
 * matching assignNextBlock. The last block is not exhausted: the task can finish normally.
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
  const threshold = nextBlockThreshold ?? 0;
  const canAdvance = Boolean(nextBlockThreshold) && theta >= nextBlockThreshold;
  return !canAdvance;
}

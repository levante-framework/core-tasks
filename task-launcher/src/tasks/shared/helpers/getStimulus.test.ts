import seedrandom from 'seedrandom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Logger } from '../../../utils/logger';
import { jsPsych } from '../../taskSetup';
import { checkEndTaskEarly } from './appTimer';
import { getStimulus } from './getStimulus';
import { buildStoryCandidates } from './storySelectionMetadata';

const storeState: Record<string, unknown> = {};

const { findNextItemMock } = vi.hoisted(() => ({
  findNextItemMock: vi.fn(),
}));

vi.mock('../../../taskStore', () => {
  const taskStore = (key?: string | Record<string, unknown>, value?: unknown) => {
    if (key === undefined || typeof key === 'object') {
      return storeState;
    }
    if (value !== undefined) {
      storeState[key] = value;
      return value;
    }
    return storeState[key];
  };
  return { taskStore };
});

vi.mock('../../taskSetup', () => ({
  jsPsych: {
    pauseExperiment: vi.fn(),
    resumeExperiment: vi.fn(),
    endCurrentTimeline: vi.fn(),
  },
  cat: {
    theta: 0,
    seMeasurement: 0.25,
    findNextItem: findNextItemMock,
  },
}));

vi.mock('../../..', () => ({
  mediaAssets: { audio: {} },
}));

vi.mock('./appTimer', () => ({
  checkEndTaskEarly: vi.fn().mockResolvedValue(undefined),
  getActiveTaskElapsedMs: vi.fn(() => 0),
}));

vi.mock('./storySelectionMetadata', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./storySelectionMetadata')>();
  return {
    ...actual,
    buildStoryCandidates: vi.fn(),
  };
});

function makeStimulus(itemId: string, overrides: Partial<StimulusType> = {}): StimulusType {
  return {
    itemId,
    block_index: 1,
    audioFile: '',
    assessmentStage: 'test_response',
    chanceLevel: 0.5,
    discrimination: 1,
    difficulty: 0,
    storyGroup: 1,
    ...overrides,
  } as StimulusType;
}

function flatCorpus(...items: StimulusType[]) {
  return { stimulus: items };
}

function blockCorpus(blocks: StimulusType[][]) {
  return { stimulus: blocks };
}

function expectedRandomPick<T>(seed: string, pool: T[]): T {
  const rng = seedrandom(seed);
  return pool[Math.floor(rng() * pool.length)];
}

describe('getStimulus', () => {
  const captureMock = vi.fn();
  const errorMock = vi.fn();

  beforeEach(() => {
    for (const key of Object.keys(storeState)) {
      delete storeState[key];
    }
    storeState.randomStorySelectionSeed = 'deterministic-seed';
    storeState.maxTime = 60;
    storeState.isPaused = false;
    storeState.currentStoryGroup = 0;
    storeState.sequentialTrials = [];
    storeState.runCat = true;

    findNextItemMock.mockReset();
    vi.mocked(buildStoryCandidates).mockReset();
    vi.mocked(checkEndTaskEarly).mockClear();
    vi.mocked(jsPsych.pauseExperiment).mockClear();
    vi.mocked(jsPsych.resumeExperiment).mockClear();

    Logger.resetInstance();
    Logger.setInstance(undefined, { taskName: 'test' } as GameParamsType, {} as UserParamsType);
    vi.spyOn(Logger.getInstance(), 'capture').mockImplementation(captureMock);
    vi.spyOn(Logger.getInstance(), 'error').mockImplementation(errorMock);
    captureMock.mockClear();
    errorMock.mockClear();
  });

  it('selects from a block-indexed corpus using CAT when no story selection mode is set', () => {
    const blockZero = [makeStimulus('b0-a', { block_index: 0 }), makeStimulus('b0-b', { block_index: 0 })];
    const blockOne = [makeStimulus('b1-a', { block_index: 1 })];
    storeState.corpora = blockCorpus([blockZero, blockOne]);

    const chosen = makeStimulus('b0-a', { block_index: 0 });
    const remaining = [makeStimulus('b0-b', { block_index: 0 })];
    findNextItemMock.mockReturnValue({ nextStimulus: chosen, remainingStimuli: remaining });

    getStimulus('stimulus', 0);

    expect(findNextItemMock).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ itemId: 'b0-a' })]),
    );
    expect(storeState.nextStimulus).toEqual(chosen);
    const corpora = storeState.corpora as { stimulus: StimulusType[][] };
    expect(corpora.stimulus[0]).toEqual(remaining);
    expect(corpora.stimulus[1]).toEqual(blockOne);
  });

  it('uses CAT on the full pool by default', () => {
    const pool = [makeStimulus('a'), makeStimulus('b', { block_index: 2 })];
    storeState.corpora = flatCorpus(...pool);

    const chosen = pool[0];
    const remaining = [pool[1]];
    findNextItemMock.mockReturnValue({ nextStimulus: chosen, remainingStimuli: remaining });

    getStimulus('stimulus');

    expect(findNextItemMock).toHaveBeenCalledTimes(1);
    expect(storeState.nextStimulus).toEqual(chosen);
    expect((storeState.corpora as { stimulus: StimulusType[] }).stimulus).toEqual(remaining);
    expect(storeState.storySelectionMetadata).toBeUndefined();
  });

  it('selects a random stimulus from the full pool when storySelection is random', () => {
    storeState.task = 'theory-of-mind';
    const pool = [
      makeStimulus('s1', { block_index: 1 }),
      makeStimulus('s2', { block_index: 2 }),
      makeStimulus('s3', { block_index: 3 }),
    ];
    storeState.corpora = flatCorpus(...pool);
    vi.mocked(buildStoryCandidates).mockReturnValue([
      { story: 1, information: 1 },
      { story: 2, information: 2 },
      { story: 3, information: 3 },
    ]);

    getStimulus('stimulus', undefined, undefined, 'random');

    const expected = expectedRandomPick(storeState.randomStorySelectionSeed as string, pool);
    expect(storeState.nextStimulus).toEqual(expected);
    const remaining = pool.filter((item) => item.itemId !== expected.itemId);
    expect((storeState.corpora as { stimulus: StimulusType[] }).stimulus).toEqual(remaining);
    expect(storeState.storySelectionMetadata).toMatchObject({
      chosenStory: expected.block_index,
      candidates: expect.any(Array),
      seed: 'deterministic-seed',
    });
    expect(findNextItemMock).not.toHaveBeenCalled();
  });

  it('selects a random stimulus from a story group when storySelection is random', () => {
    storeState.task = 'theory-of-mind';
    const groupOne = [
      makeStimulus('g1-a', { block_index: 10, storyGroup: 1 }),
      makeStimulus('g1-b', { block_index: 11, storyGroup: 1 }),
    ];
    const groupTwo = [makeStimulus('g2-a', { block_index: 20, storyGroup: 2 })];
    storeState.corpora = flatCorpus(...groupOne, ...groupTwo);
    vi.mocked(buildStoryCandidates).mockReturnValue([
      { story: 10, information: 1 },
      { story: 11, information: 2 },
    ]);

    getStimulus('stimulus', undefined, 1, 'random');

    const expected = expectedRandomPick(storeState.randomStorySelectionSeed as string, groupOne);
    expect(storeState.nextStimulus).toEqual(expected);
    expect(storeState.storySelectionMetadata).toMatchObject({
      storyGroup: 1,
      chosenStory: expected.block_index,
    });
  });

  it('picks the highest-information story when storySelection is information without a story group', () => {
    storeState.task = 'theory-of-mind';
    const low = makeStimulus('low', { block_index: 1 });
    const high = makeStimulus('high', { block_index: 2 });
    const pool = [low, high];
    storeState.corpora = flatCorpus(...pool);
    vi.mocked(buildStoryCandidates).mockReturnValue([
      { story: 1, information: 0.5 },
      { story: 2, information: 3 },
    ]);

    getStimulus('stimulus', undefined, undefined, 'information');

    expect(storeState.nextStimulus).toEqual(high);
    expect((storeState.corpora as { stimulus: StimulusType[] }).stimulus).toEqual([low]);
    expect(storeState.storySelectionMetadata).toMatchObject({ chosenStory: 2 });
    expect(captureMock).not.toHaveBeenCalledWith(
      'Information-based story selection failed; falling back to random selection',
    );
  });

  it('randomly selects among the top two information stories when a story group is set', () => {
    storeState.task = 'theory-of-mind';
    const storyA = makeStimulus('story-a', { block_index: 1, storyGroup: 1 });
    const storyB = makeStimulus('story-b', { block_index: 2, storyGroup: 1 });
    const storyC = makeStimulus('story-c', { block_index: 3, storyGroup: 1 });
    const narrowedPool = [storyA, storyB, storyC];
    storeState.corpora = flatCorpus(...narrowedPool, makeStimulus('other-group', { block_index: 9, storyGroup: 2 }));
    vi.mocked(buildStoryCandidates).mockReturnValue([
      { story: 1, information: 5 },
      { story: 2, information: 4 },
      { story: 3, information: 1 },
    ]);

    getStimulus('stimulus', undefined, 1, 'information');

    const topPool = [storyA, storyB];
    const expected = expectedRandomPick(storeState.randomStorySelectionSeed as string, topPool);
    expect(storeState.nextStimulus).toEqual(expected);
    expect([1, 2]).toContain((storeState.nextStimulus as StimulusType).block_index);
    expect(storeState.storySelectionMetadata).toMatchObject({ storyGroup: 1, chosenStory: expected.block_index });
  });

  it('falls back to random selection when all story information scores are zero', () => {
    storeState.task = 'theory-of-mind';
    const pool = [makeStimulus('a', { block_index: 1 }), makeStimulus('b', { block_index: 2 })];
    storeState.corpora = flatCorpus(...pool);
    vi.mocked(buildStoryCandidates).mockReturnValue([
      { story: 1, information: 0 },
      { story: 2, information: 0 },
    ]);

    getStimulus('stimulus', undefined, undefined, 'information');

    const expected = expectedRandomPick(storeState.randomStorySelectionSeed as string, pool);
    expect(storeState.nextStimulus).toEqual(expected);
    expect(captureMock).toHaveBeenCalledWith('No stories with non-zero information scores in selection pool');
    expect(captureMock).toHaveBeenCalledWith(
      'Information-based story selection failed; falling back to random selection',
    );
  });

  it('falls back to random selection when the highest-information story is missing from the pool', () => {
    storeState.task = 'theory-of-mind';
    const pool = [makeStimulus('a', { block_index: 1 }), makeStimulus('b', { block_index: 2 })];
    storeState.corpora = flatCorpus(...pool);
    vi.mocked(buildStoryCandidates).mockReturnValue([{ story: 99, information: 10 }]);

    getStimulus('stimulus', undefined, undefined, 'information');

    const expected = expectedRandomPick(storeState.randomStorySelectionSeed as string, pool);
    expect(storeState.nextStimulus).toEqual(expected);
    expect(errorMock).toHaveBeenCalledWith('Highest-information story block_index 99 not found in selection pool');
    expect(captureMock).toHaveBeenCalledWith(
      'Information-based story selection failed; falling back to random selection',
    );
  });

  it('falls back to random selection when top-information stories do not match any stimuli in the story group pool', () => {
    storeState.task = 'theory-of-mind';
    const pool = [makeStimulus('orphan', { block_index: 5, storyGroup: 1 })];
    storeState.corpora = flatCorpus(...pool);
    vi.mocked(buildStoryCandidates).mockReturnValue([
      { story: 1, information: 2 },
      { story: 2, information: 1 },
    ]);

    getStimulus('stimulus', undefined, 1, 'information');

    expect(storeState.nextStimulus).toEqual(pool[0]);
    expect(errorMock).toHaveBeenCalledWith('No stimuli matched top-information stories in selection pool');
    expect(captureMock).toHaveBeenCalledWith(
      'Information-based story selection failed; falling back to random selection',
    );
  });

  it('throws when the theory-of-mind selection pool is empty', () => {
    storeState.task = 'theory-of-mind';
    storeState.corpora = flatCorpus();

    expect(() => getStimulus('stimulus', undefined, undefined, 'random')).toThrow(
      'Theory of mind selection pool is empty',
    );
  });

  it('pauses for the time check and stores the next stimulus', () => {
    storeState.task = 'theory-of-mind';
    storeState.corpora = flatCorpus(makeStimulus('only'));
    vi.mocked(buildStoryCandidates).mockReturnValue([{ story: 1, information: 1 }]);

    getStimulus('stimulus', undefined, undefined, 'random');

    expect(jsPsych.pauseExperiment).toHaveBeenCalledTimes(1);
    expect(checkEndTaskEarly).toHaveBeenCalled();
    expect(storeState.nextStimulus).toBeDefined();
  });
});

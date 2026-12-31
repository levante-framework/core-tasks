// Real taskStore, getCorpus, getStimulus and jsCAT. Only the CSV download, media map and jsPsych are stubbed.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setTaskStore, taskStore } from '../../../taskStore';
import { Logger } from '../../../utils/logger';
import { initializeCat } from '../../taskSetup';
import { setSharedConfig } from './config';
import { getCorpus } from './getCorpus';
import { getStimulus } from './getStimulus';

const { parseMock } = vi.hoisted(() => {
  const g = globalThis as any;
  g.window = g;
  g.location = { protocol: 'http:', href: 'http://localhost/', search: '' };
  return { parseMock: vi.fn() };
});

vi.mock('@bdelab/roar-utils', () => ({ getDevice: () => 'desktop' }));
vi.mock('../../../i18n/i18n', () => ({}));
vi.mock('papaparse', () => ({ default: { parse: parseMock } }));
vi.mock('../../..', () => ({ mediaAssets: { audio: { clip: 'clip.mp3' }, images: {}, video: {} } }));
vi.mock('jspsych', () => ({
  initJsPsych: () => ({
    opts: {},
    pauseExperiment: () => {},
    resumeExperiment: () => {},
    endCurrentTimeline: () => {},
  }),
}));
vi.mock('./appTimer', () => ({ checkEndTaskEarly: async () => false, getActiveTaskElapsedMs: () => 0 }));
vi.mock('../trials', () => ({}));

// Chance levels differ between rows, as in the Theory of Mind retest bank.
const rows = [
  { id: 'intro', stage: 'instructions', chance: '' },
  { id: 'q1', stage: 'test_response', chance: '0.5' },
  { id: 'q2', stage: 'test_response', chance: '0.33' },
  { id: 'q3', stage: 'test_response', chance: '0.25' },
  { id: 'q4', stage: 'test_response', chance: '0.5' },
].map(({ id, stage, chance }, i) => ({
  source: 't',
  block_index: '1',
  task: 'theory-of-mind',
  prompt: '',
  item: id,
  orig_item_num: '',
  trial_type: stage === 'instructions' ? 'instructions' : 'question',
  time_limit: '',
  answer: 'a',
  assessment_stage: stage,
  chance_level: chance,
  difficulty: String(i - 2),
  item_id: id,
  item_uid: id,
  response_alternatives: 'b',
  audio_file: 'clip',
  trial_num: String(i + 1),
  discrimination: '',
}));

async function administer(cat: boolean) {
  parseMock.mockImplementation((_url: string, callbacks: any) => callbacks.complete({ data: rows }));
  setTaskStore(
    await setSharedConfig(null, { taskName: 'theory-of-mind', age: 8, language: 'es', cat } as any, {} as any),
  );
  await getCorpus({ corpus: 'x', task: 'theory-of-mind', sequentialStimulus: true }, false);
  initializeCat();
  const order: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    getStimulus('stimulus');
    order.push(taskStore().nextStimulus.itemId);
  }
  return order;
}

describe('getStimulus item order', () => {
  beforeEach(() => {
    Logger.resetInstance();
    Logger.setInstance(undefined, {} as any, {} as any);
  });

  it('keeps corpus order when CAT is off and chance levels differ', async () => {
    const order = await administer(false);
    expect(taskStore().runCat).toBe(false);
    expect(order).toEqual(['intro', 'q1', 'q2', 'q3', 'q4']);
  });

  it('still lets jsCAT choose the order when CAT is on', async () => {
    const order = await administer(true);
    expect(taskStore().runCat).toBe(true);
    expect(order).not.toEqual(['intro', 'q1', 'q2', 'q3', 'q4']);
  });
});

vi.mock('@jspsych-contrib/plugin-html-multi-response', () => ({ default: class {} }));

import { beforeEach, describe, expect, it, vi } from 'vitest';

const state: Record<string, any> = {};
vi.mock('../../../taskStore', () => {
  const taskStore: any = (key?: any, value?: any) => {
    if (key === undefined || typeof key === 'object') return state;
    if (value !== undefined) {
      state[key] = value;
      return value;
    }
    return state[key];
  };
  taskStore.transact = (key: string, fn: (old: any) => any) => {
    state[key] = fn(state[key]);
  };
  return { taskStore };
});
vi.mock('../../taskSetup', () => ({
  isTouchScreen: false,
  jsPsych: { data: { addDataToLastTrial: vi.fn() }, finishTrial: vi.fn() },
}));
vi.mock('../../..', () => ({ mediaAssets: { images: {}, audio: {} } }));
vi.mock('../../shared/helpers', () => ({
  addExperimenterButtons: vi.fn(),
  camelize: (s: string) => s,
  disableOkButton: vi.fn(),
  enableOkButton: vi.fn(),
  getParticipantUtilityButtonsHtml: () => '',
  PageAudioHandler: { stopAndDisconnectNode: vi.fn(), replayPresses: 0 },
  PageStateHandler: class {},
  prepareChoices: vi.fn(),
  removeFromSequentialTrials: vi.fn(),
  selectNextSequentialTrial: vi.fn(),
  setupFullscreenButton: vi.fn(),
  setupReplayAudio: vi.fn(),
  updateTheta: vi.fn(),
}));
vi.mock('../../shared/helpers/displayDebugInfo', () => ({ displayDebugInfo: vi.fn() }));
vi.mock('../../shared/helpers/shouldTerminateCat', () => ({ shouldTerminateCat: vi.fn() }));
vi.mock('../../shared/trials', () => ({ finishTaskEarly: vi.fn() }));

import { legacyStimulus } from './legacyStimulus';
import { stimulus } from './stimulus';

describe.each([
  ['stimulus (v2)', stimulus],
  ['legacyStimulus (v1)', legacyStimulus],
])('%s testTrialCount', (_name, factory: any) => {
  beforeEach(() => {
    for (const k of Object.keys(state)) delete state[k];
    Object.assign(state, {
      testTrialCount: 0,
      numIncorrect: 0,
      maxIncorrect: 99,
      heavyInstructions: false,
      runCat: false,
      sequentialTrials: [],
      choices: ['a', 'b', 'c'],
      storeItemId: false,
      nextStimulus: {
        itemId: 'x',
        trialType: 'test-dimensions',
        assessmentStage: 'test_response',
        trialNumber: 1,
        block_index: 0,
        distractors: ['b', 'c'],
        answer: 'a',
      },
    });
  });
  it('counts one finished test trial once', () => {
    const trial = factory();
    trial.on_finish({});
    expect(state.testTrialCount).toBe(1);
  });
});

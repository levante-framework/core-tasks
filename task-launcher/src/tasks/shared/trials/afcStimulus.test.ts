import { beforeEach, describe, expect, it, vi } from 'vitest';
import { afcStimulusTemplate } from './afcStimulus';

const { mockAddDataToLastTrial, storeState } = vi.hoisted(() => ({
  mockAddDataToLastTrial: vi.fn(),
  storeState: {
    debug: false,
    runCat: false,
    corpus: 'vocab-item-bank',
    storeItemId: false,
    numIncorrect: 0,
    maxIncorrect: 99,
    sequentialTrials: [],
  } as Record<string, unknown>,
}));

vi.mock('@jspsych-contrib/plugin-html-multi-response', () => ({ default: {} }));
vi.mock('../../..', () => ({ mediaAssets: { images: {} } }));
vi.mock('../../../utils/logger', () => ({
  Logger: { getInstance: () => ({ error: vi.fn() }) },
}));
vi.mock('../../taskSetup', () => ({
  isTouchScreen: false,
  jsPsych: {
    data: { addDataToLastTrial: mockAddDataToLastTrial },
  },
}));
vi.mock('../../../taskStore', () => {
  const taskStore = (key?: string | Record<string, unknown>, value?: unknown) => {
    if (key === undefined || typeof key === 'object') return storeState;
    if (value !== undefined) {
      storeState[key] = value;
      return value;
    }
    return storeState[key];
  };
  taskStore.transact = (key: string, updater: (oldVal: number) => number) => {
    storeState[key] = updater((storeState[key] as number) ?? 0);
  };
  return { taskStore };
});
vi.mock('../helpers', () => ({
  addExperimenterButtons: vi.fn(),
  addPracticeButtonListeners: vi.fn(),
  camelize: (value: string) => value,
  enableOkButton: vi.fn(),
  getAudioKeysContainerHtml: vi.fn(),
  getParticipantUtilityButtonsHtml: vi.fn(),
  handleStaggeredButtons: vi.fn(),
  PageAudioHandler: {
    stopAndDisconnectNode: vi.fn(),
    replayPresses: 0,
  },
  PageStateHandler: vi.fn(),
  removeFromSequentialTrials: vi.fn(),
  selectNextSequentialTrial: vi.fn(),
  setSentryContext: vi.fn(),
  setSkipCurrentBlock: vi.fn(),
  setupFullscreenButton: vi.fn(),
  setupReplayAudio: vi.fn(),
  shouldTerminateCat: vi.fn(),
  updateTheta: vi.fn(),
}));
vi.mock('../helpers/animateImages', () => ({ getItemAnimations: vi.fn() }));
vi.mock('../helpers/displayDebugInfo', () => ({ displayDebugInfo: vi.fn() }));
vi.mock('.', () => ({ finishTaskEarly: vi.fn() }));

const trial = {
  itemId: 'item-1',
  item: '1',
  trialType: 'test',
  assessmentStage: 'test_response',
  itemUid: 'vocab_1',
  audioFile: 'prompt',
  distractors: 'a,b,c',
};

const layoutConfigMap: Record<string, LayoutConfigType> = {
  'item-1': {
    playAudioOnLoad: true,
    staggered: { enabled: false, trialTypes: [] },
    classOverrides: {
      buttonContainerClassList: ['lev-response-row', 'multi-4'],
      buttonClassList: ['image'],
      promptClassList: ['lev-row-container', 'instruction'],
      stimulusContainerClassList: ['lev-stim-content-x-3'],
    },
    prompt: { enabled: true, aboveStimulus: true },
    equalSizeStim: false,
    disableButtonsWhenAudioPlaying: false,
    isPracticeTrial: false,
    isInstructionTrial: false,
    randomizeChoiceOrder: false,
    isStaggered: false,
    isImageButtonResponse: false,
    showStimImage: true,
    response: {
      target: 'y',
      displayValues: ['w', 'x', 'y', 'z'],
      values: ['w', 'x', 'y', 'z'],
      targetIndex: 2,
    },
    inCorrectTrialConfig: { onIncorrectTrial: 'end' },
    multiStimImage: false,
    disableOkButton: true,
    animationTimeControl: null,
    givePracticeFeedback: false,
  },
};

function savedTrialData() {
  return Object.assign({}, ...mockAddDataToLastTrial.mock.calls.map(([payload]) => payload));
}

describe('afcStimulus response location', () => {
  beforeEach(() => {
    mockAddDataToLastTrial.mockClear();
    storeState.numIncorrect = 0;
  });

  it('records the on-screen button index, including the first option', () => {
    const stimulus = afcStimulusTemplate(
      {
        responseAllowed: true,
        promptAboveButtons: false,
        task: 'vocab',
        layoutConfigMap,
        terminateCat: false,
      },
      trial as never,
    );

    stimulus.on_finish({ button_response: 0 });
    expect(savedTrialData().responseLocation).toBe(0);

    mockAddDataToLastTrial.mockClear();
    stimulus.on_finish({ button_response: 2 });
    expect(savedTrialData().responseLocation).toBe(2);
  });
});

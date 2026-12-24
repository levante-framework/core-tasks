import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockLoggerError, mockAddDataToLastTrial, mockCancelAllKeyboardResponses, timelineVars } = vi.hoisted(() => ({
  mockLoggerError: vi.fn(),
  mockAddDataToLastTrial: vi.fn(),
  mockCancelAllKeyboardResponses: vi.fn(),
  timelineVars: {
    corpusRow: {
      assessmentStage: 'test_response',
      trialType: 'hearts',
      timeLimit: '1500',
    },
    position: 0,
    stimulus: 'heart',
  } as Record<string, unknown>,
}));

vi.mock('@jspsych-contrib/plugin-html-multi-response', () => ({ default: {} }));
vi.mock('../../..', () => ({ mediaAssets: { images: {} } }));
vi.mock('../../../utils/logger', () => ({
  Logger: { getInstance: () => ({ error: mockLoggerError }) },
}));
vi.mock('../../shared/helpers', () => ({
  addExperimenterButtons: vi.fn(),
  addKeyHelpers: vi.fn(),
  setupFullscreenButton: vi.fn(),
}));
vi.mock('../../shared/helpers/shouldTerminateCat', () => ({
  shouldTerminateCat: vi.fn(),
}));
vi.mock('../../shared/trials', () => ({
  finishTaskEarly: vi.fn(),
}));
vi.mock('../helpers/touchResponseRouting', () => ({
  setupHafMultiResponseTouchRouting: vi.fn(),
}));
vi.mock('../../taskSetup', () => ({
  isTouchScreen: false,
  jsPsych: {
    timelineVariable: (key: string) => timelineVars[key],
    pluginAPI: {
      cancelAllKeyboardResponses: mockCancelAllKeyboardResponses,
      setTimeout: vi.fn(),
    },
    data: {
      addDataToLastTrial: mockAddDataToLastTrial,
    },
    finishTrial: vi.fn(),
  },
}));

import { stimulus } from './stimulus';

describe('hearts-and-flowers stimulus on_finish timeout handling', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('marks timedOut=true and does not log an error when responses are undefined', () => {
    const trial = stimulus();
    const data: Record<string, unknown> = {};

    trial.on_finish(data);

    expect(data.timedOut).toBe(true);
    expect(data.correct).toBe(false);
    expect(mockLoggerError).not.toHaveBeenCalled();
    expect(mockAddDataToLastTrial).toHaveBeenCalledWith(
      expect.objectContaining({
        response: null,
        responseLocation: null,
      }),
    );
  });

  it('marks timedOut=true and does not log an error when responses are null', () => {
    const trial = stimulus();
    const data: Record<string, unknown> = {
      button_response: null,
      keyboard_response: null,
    };

    trial.on_finish(data);

    expect(data.timedOut).toBe(true);
    expect(data.correct).toBe(false);
    expect(mockLoggerError).not.toHaveBeenCalled();
  });

  it('logs an error when an invalid non-null response is received', () => {
    const trial = stimulus();
    const data: Record<string, unknown> = {
      button_response: 99,
      keyboard_response: null,
    };

    trial.on_finish(data);

    expect(data.timedOut).toBe(false);
    expect(mockLoggerError).toHaveBeenCalledTimes(1);
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';

// clips the fake server can deliver; anything else fails to load
const available = new Map<string, AudioBuffer>();
const jsPsychBuffers = new Map<string, AudioBuffer | 'tmp'>();
const storeState: Record<string, unknown> = {};

vi.mock('../../..', () => ({
  mediaAssets: {
    audio: {
      storyOne: 'story-one.mp3',
      storyTwo: 'story-two.mp3',
      nullAudio: 'null.mp3',
    },
  },
}));

vi.mock('../../../taskStore', () => ({
  taskStore: (key?: string, value?: unknown) => {
    if (key !== undefined) storeState[key] = value;
    return storeState;
  },
}));

vi.mock('../../taskSetup', () => ({
  jsPsych: {
    endExperiment: vi.fn(),
    pluginAPI: {
      // mirrors jsPsych 7.3.4: a clip that is still loading resolves to "tmp"
      getAudioBuffer: async (uri: string) => {
        const existing = jsPsychBuffers.get(uri);
        if (existing) return existing;
        jsPsychBuffers.set(uri, 'tmp');
        await new Promise((resolve) => setTimeout(resolve, 5));
        const clip = available.get(uri);
        if (!clip) throw '404';
        jsPsychBuffers.set(uri, clip);
        return clip;
      },
    },
  },
}));

import { jsPsych } from '../../taskSetup';
import { PageStateHandler } from './PageStateHandler';

class FakeAudioBuffer {
  duration: number;

  constructor(duration: number) {
    this.duration = duration;
  }
}

const clip = (duration: number) => new FakeAudioBuffer(duration) as unknown as AudioBuffer;

describe('PageStateHandler narration duration', () => {
  beforeEach(() => {
    available.clear();
    jsPsychBuffers.clear();
    storeState.taskAborted = false;
    storeState.effectiveStoppingRule = 'taskAbort';
    vi.stubGlobal('AudioBuffer', FakeAudioBuffer);
    vi.stubGlobal('document', { getElementById: () => null });
    vi.mocked(jsPsych.endExperiment).mockClear();
  });

  it('sums preloaded clips', async () => {
    jsPsychBuffers.set('story-one.mp3', clip(1.5));
    jsPsychBuffers.set('story-two.mp3', clip(0.5));

    const duration = await new PageStateHandler(['storyOne', 'storyTwo'], true).getStimulusDurationMs();

    expect(duration).toBe(2000);
    expect(jsPsych.endExperiment).not.toHaveBeenCalled();
  });

  it('waits for a clip that was not preloaded instead of ending the run', async () => {
    available.set('story-one.mp3', clip(1.5));

    const pages = [new PageStateHandler('storyOne', true), new PageStateHandler('storyOne', true)];

    expect(await Promise.all(pages.map((page) => page.getStimulusDurationMs()))).toEqual([1500, 1500]);
    expect(jsPsych.endExperiment).not.toHaveBeenCalled();
    expect(storeState.taskAborted).toBe(false);
  });

  it('aborts the run without completing it when a clip cannot be loaded', async () => {
    available.set('story-one.mp3', clip(1));
    vi.mocked(jsPsych.endExperiment).mockImplementationOnce(() => {
      // on_finish reads this flag to decide whether to mark the run completed
      expect(storeState.taskAborted).toBe(true);
    });

    const page = new PageStateHandler(['storyOne', 'storyTwo'], true);

    await expect(page.getStimulusDurationMs()).rejects.toThrow('narration clip not loaded: storyTwo');
    expect(jsPsych.endExperiment).toHaveBeenCalledOnce();
    expect(storeState.effectiveStoppingRule).toBe('errorOut');
  });

  it('keeps the sufficientTrials stop reason', async () => {
    storeState.effectiveStoppingRule = 'sufficientTrials';

    await expect(new PageStateHandler('storyTwo', true).getStimulusDurationMs()).rejects.toThrow('storyTwo');
    expect(storeState.effectiveStoppingRule).toBe('sufficientTrials');
  });
});

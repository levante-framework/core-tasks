import { beforeEach, describe, expect, it, vi } from 'vitest';

const loaded = new Map<string, AudioBuffer | null>();

vi.mock('../../..', () => ({
  mediaAssets: {
    audio: {
      storyOne: 'story-one.mp3',
      storyTwo: 'story-two.mp3',
      nullAudio: 'null.mp3',
    },
  },
}));

vi.mock('../../taskSetup', () => ({
  jsPsych: {
    endExperiment: vi.fn(),
    pluginAPI: {
      getAudioBuffer: async (uri: string) => loaded.get(uri) ?? null,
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

describe('PageStateHandler narration duration', () => {
  beforeEach(() => {
    loaded.clear();
    vi.stubGlobal('AudioBuffer', FakeAudioBuffer);
    vi.stubGlobal('document', { getElementById: () => null });
    vi.mocked(jsPsych.endExperiment).mockClear();
  });

  it('sums the decoded clips', async () => {
    loaded.set('story-one.mp3', new FakeAudioBuffer(1.5) as unknown as AudioBuffer);
    loaded.set('story-two.mp3', new FakeAudioBuffer(0.5) as unknown as AudioBuffer);

    const duration = await new PageStateHandler(['storyOne', 'storyTwo'], true).getStimulusDurationMs();

    expect(duration).toBe(2000);
    expect(jsPsych.endExperiment).not.toHaveBeenCalled();
  });

  it('stops the run when a narration clip was not loaded', async () => {
    loaded.set('story-one.mp3', new FakeAudioBuffer(1) as unknown as AudioBuffer);

    const page = new PageStateHandler(['storyOne', 'storyTwo'], true);

    await expect(page.getStimulusDurationMs()).rejects.toThrow('narration clip not loaded: storyTwo');
    expect(jsPsych.endExperiment).toHaveBeenCalledOnce();
  });
});

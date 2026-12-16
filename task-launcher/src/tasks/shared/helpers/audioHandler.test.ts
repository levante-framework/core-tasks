import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../..', () => ({
  mediaAssets: {
    audio: {
      mentalRotationPrompt1Downex: 'prompt.mp3',
      inputAudioCue: 'ding.mp3',
      nullAudio: 'null.mp3',
    },
  },
}));

vi.mock('../../../taskStore', () => ({
  taskStore: () => ({ showAudioKeys: false }),
}));

const playedUris: string[] = [];

vi.mock('../../taskSetup', () => ({
  jsPsych: {
    pluginAPI: {
      getAudioBuffer: async (uri: string) => {
        playedUris.push(uri);
        return null;
      },
      audioContext: () => ({
        destination: {},
        createBufferSource: () => ({ connect: () => {}, start: () => {}, onended: null }),
      }),
    },
  },
}));

import { PageAudioHandler } from './audioHandler';

const onLoadConfig: AudioConfigType = { restrictRepetition: { enabled: true, maxRepetitions: 2 } };
const replayConfig: AudioConfigType = { restrictRepetition: { enabled: false } };

describe('PageAudioHandler repeat limiting', () => {
  beforeEach(() => {
    playedUris.length = 0;
    PageAudioHandler.replays = 0;
    PageAudioHandler.audioKey = '';
  });

  it('replaces a prompt with the ding after it repeats past maxRepetitions', async () => {
    for (let i = 0; i < 4; i++) {
      await PageAudioHandler.playAudio('mentalRotationPrompt1Downex', onLoadConfig);
    }

    expect(playedUris).toEqual(['prompt.mp3', 'prompt.mp3', 'prompt.mp3', 'ding.mp3']);
  });

  it('does not reset the repeat count when replay passes the kebab-case key for the same clip', async () => {
    for (let i = 0; i < 3; i++) {
      await PageAudioHandler.playAudio('mentalRotationPrompt1Downex', onLoadConfig);
    }

    // replay button plays the raw corpus key
    await PageAudioHandler.playAudio('mental-rotation-prompt1-downex', replayConfig);
    await PageAudioHandler.playAudio('mentalRotationPrompt1Downex', onLoadConfig);

    expect(playedUris[playedUris.length - 2]).toBe('prompt.mp3');
    expect(playedUris[playedUris.length - 1]).toBe('ding.mp3');
  });
});

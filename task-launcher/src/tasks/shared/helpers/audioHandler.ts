import { mediaAssets } from '../../..';
import { taskStore } from '../../../taskStore';
import { jsPsych } from '../../taskSetup';
import { appendAudioKey } from './audioKeysContainer';
import { camelize } from './camelize';

export class PageAudioHandler {
  constructor() {
    throw new Error('Cannot initialize the singleton static class PageAudioHandler');
  }

  static audioContext: BaseAudioContext;
  static audioKey: string;
  static audioUri: string;
  static audioSource?: AudioBufferSourceNode;
  static additionalStop: (() => void) | null = null;
  static replayPresses: number;
  static replays: number = 0;

  static defaultAudioConfig: AudioConfigType = {
    restrictRepetition: {
      enabled: true,
      maxRepetitions: 2,
    },
  };

  static stopAndDisconnectNode(cancelOnEnded = false) {
    try {
      PageAudioHandler.additionalStop?.();
    } catch {
      // Choice-chain cleanup must not block stopping the current node.
    }
    if (PageAudioHandler.audioSource) {
      if (cancelOnEnded) {
        PageAudioHandler.audioSource.onended = null;
      }
      PageAudioHandler.audioSource.stop();
      PageAudioHandler.audioSource.disconnect();
      PageAudioHandler.audioSource = undefined;
    }
  }

  static async getAudioDuration(audioUri: string) {
    const audioBuffer = (await jsPsych.pluginAPI.getAudioBuffer(audioUri)) as AudioBuffer | null;
    return audioBuffer?.duration;
  }

  static async playAudio(
    audioKey: string,
    config: AudioConfigType = PageAudioHandler.defaultAudioConfig,
    setClassAudioField: boolean = true,
    audioKeysContainerClass?: string,
  ) {
    const { enabled, maxRepetitions } = config.restrictRepetition;
    const { onEnded } = config;

    let resolvedAudioKey = audioKey;
    // callers pass both kebab-case corpus keys and camelCase asset keys for the same clip
    const normalizedAudioKey = camelize(audioKey);
    let audioUri = mediaAssets.audio[normalizedAudioKey] || mediaAssets.audio.nullAudio;

    // check for repeat audio
    if (PageAudioHandler.audioKey === normalizedAudioKey && enabled) {
      PageAudioHandler.replays++;
    } else if (enabled) {
      PageAudioHandler.replays = 0;
    }

    if (setClassAudioField) {
      PageAudioHandler.audioKey = normalizedAudioKey;
      PageAudioHandler.audioUri = audioUri;
    }

    // replace audio with ding if it has already been played twice
    if (enabled && maxRepetitions !== undefined && PageAudioHandler.replays > maxRepetitions) {
      resolvedAudioKey = 'inputAudioCue';
      audioUri = mediaAssets.audio.inputAudioCue;
    }

    if (taskStore().showAudioKeys) {
      appendAudioKey(resolvedAudioKey, audioKeysContainerClass);
    }

    try {
      const jsPsychAudioCtx = jsPsych.pluginAPI.audioContext();

      // Returns a promise of the AudioBuffer of the preloaded file path.
      const audioBuffer = (await jsPsych.pluginAPI.getAudioBuffer(audioUri)) as AudioBuffer | null;

      const audioSource: AudioBufferSourceNode = jsPsychAudioCtx.createBufferSource();
      PageAudioHandler.audioSource = audioSource;
      audioSource.buffer = audioBuffer;
      audioSource.connect(jsPsychAudioCtx.destination);
      audioSource.onended = () => {
        if (PageAudioHandler.replays === maxRepetitions && enabled) {
          const audioConfig: AudioConfigType = {
            restrictRepetition: {
              enabled: false,
            },
            onEnded: () => {
              if (onEnded) onEnded();
            },
          };

          PageAudioHandler.playAudio('inputAudioCue', audioConfig, false);
        } else {
          if (onEnded) onEnded();
        }
      };
      audioSource.start(0);
    } catch {
      // Swallow errors to avoid test/runtime crashes when audio cannot be played
      return;
    }
  }
}

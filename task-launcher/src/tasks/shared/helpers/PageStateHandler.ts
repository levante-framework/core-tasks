/**
 * Class that handles the page state in a singleton
 * stores the stimuli length and replay button state and modifier
 */

import { mediaAssets } from '../../..';
import { taskStore } from '../../../taskStore';
import { jsPsych } from '../../taskSetup';
import { camelize } from './camelize';
import { loadAudioBuffer } from './loadAudioBuffer';

function isDecodedClip(clip: unknown): clip is AudioBuffer {
  return typeof AudioBuffer !== 'undefined' && clip instanceof AudioBuffer;
}

export class PageStateHandler {
  audioFile: string | string[];
  audioUri: string | string[];
  audioBuffer?: AudioBuffer | AudioBuffer[];
  replayBtn: HTMLButtonElement;
  playStimulusOnLoad: boolean;
  replayEnableTimeoutId?: ReturnType<typeof setTimeout>;

  constructor(audioFile: string | string[], playStimulusOnLoad: boolean) {
    this.audioFile = audioFile;
    if (typeof this.audioFile === 'string') {
      this.audioUri = mediaAssets.audio[camelize(this.audioFile)] || mediaAssets.audio.nullAudio;
    } else {
      this.audioUri = this.audioFile.map((audio: string) => mediaAssets.audio[camelize(audio)]);
    }
    this.getbuffer();
    this.replayBtn = document.getElementById('replay-btn-revisited') as HTMLButtonElement;
    this.playStimulusOnLoad = playStimulusOnLoad !== undefined ? playStimulusOnLoad : true;
  }

  async getbuffer() {
    if (this.audioBuffer) {
      return this.audioBuffer;
    }
    if (typeof this.audioUri === 'string') {
      this.audioBuffer = (await loadAudioBuffer(this.audioUri).catch(() => null)) as AudioBuffer;
      return this.audioBuffer;
    } else {
      // a failed load becomes null so getStimulusDurationMs can name the clip
      this.audioBuffer = (await Promise.all(
        this.audioUri.map((audio: string) => loadAudioBuffer(audio).catch(() => null)),
      )) as AudioBuffer[];
      return this.audioBuffer;
    }
  }

  async getStimulusDurationMs() {
    const buffer = await this.getbuffer();
    const clips = Array.isArray(buffer) ? buffer : [buffer];
    const names = Array.isArray(this.audioFile) ? this.audioFile : [this.audioFile];
    const missing = names.filter((_, index) => !isDecodedClip(clips[index]));
    if (missing.length) {
      // without taskAborted, ending the experiment would mark the run completed
      if (taskStore().effectiveStoppingRule !== 'sufficientTrials') {
        taskStore('effectiveStoppingRule', 'errorOut');
      }
      taskStore('taskAborted', true);
      jsPsych.endExperiment();
      throw new Error(`narration clip not loaded: ${missing.join(', ')}`);
    }
    return clips.reduce((total, clip) => total + (clip as AudioBuffer).duration * 1000, 0);
  }

  isReplayBtnEnabled() {
    return this.replayBtn.hasAttribute('disabled');
  }

  cancelScheduledReplayEnable() {
    if (this.replayEnableTimeoutId !== undefined) {
      clearTimeout(this.replayEnableTimeoutId);
      this.replayEnableTimeoutId = undefined;
    }
  }

  scheduleReplayEnableAfterMs(delayMs: number) {
    this.cancelScheduledReplayEnable();
    this.replayEnableTimeoutId = setTimeout(() => {
      this.replayEnableTimeoutId = undefined;
      this.enableReplayBtn();
    }, delayMs);
  }

  enableReplayBtn() {
    this.replayBtn.disabled = false;
  }

  disableReplayBtn() {
    this.cancelScheduledReplayEnable();
    this.replayBtn.disabled = true;
  }
}

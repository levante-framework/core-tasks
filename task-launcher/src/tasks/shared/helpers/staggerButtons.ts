import { mediaAssets } from '../../..';
import { taskStore } from '../../../taskStore';
import { Logger } from '../../../utils/logger';
import { jsPsych } from '../../taskSetup';
import { PageAudioHandler } from './audioHandler';
import { camelize } from './camelize';
import type { PageStateHandler } from './PageStateHandler';

let staggerEnabled = true;
let playbackGeneration = 0;
let staggerTimeout: ReturnType<typeof setTimeout> | null = null;
let replayEnableTimeout: ReturnType<typeof setTimeout> | null = null;
const revealTimeouts: ReturnType<typeof setTimeout>[] = [];
const scheduledSources: AudioBufferSourceNode[] = [];

function superseded(): Promise<void> {
  return new Promise(() => {});
}

function stillCurrent(generation: number, currentTrialId?: string) {
  if (!staggerEnabled || generation !== playbackGeneration) return false;
  if (!currentTrialId) return true;
  return taskStore().nextStimulus?.itemId === currentTrialId;
}

function releaseSource(source: AudioBufferSourceNode) {
  source.onended = null;
  try {
    source.stop();
  } catch {
    // stop() rejects once the node has already ended.
  }
  try {
    source.disconnect();
  } catch {
    // Already disconnected.
  }
}

function stopScheduledPlayback() {
  playbackGeneration += 1;
  if (staggerTimeout) clearTimeout(staggerTimeout);
  staggerTimeout = null;
  if (replayEnableTimeout) clearTimeout(replayEnableTimeout);
  replayEnableTimeout = null;
  for (const timeout of revealTimeouts) clearTimeout(timeout);
  revealTimeouts.length = 0;
  const sources = scheduledSources.splice(0, scheduledSources.length);
  for (const source of sources) releaseSource(source);
  taskStore('staggerTimeout', undefined);
  taskStore('replayEnableTimeout', undefined);
}

PageAudioHandler.additionalStop = stopScheduledPlayback;

function choiceUri(audioName: string) {
  const audioKey = camelize(audioName);
  if (!mediaAssets.audio[audioKey]) {
    Logger.getInstance().error(new Error(`Audio Asset not available for: ${audioName}`), {
      source: 'handleStaggeredButtons',
      audio: audioName,
    });
  }
  return mediaAssets.audio[audioKey] || mediaAssets.audio.nullAudio;
}

function revealButton(button: HTMLButtonElement, pulseButtons: boolean) {
  button.classList.remove('lev-staggered-grayscale', 'lev-staggered-opacity');
  if (!pulseButtons) return;
  button.style.animation = 'none';
  button.offsetHeight;
  button.style.animation = 'pulse 2s 0s 1';
}

export const handleStaggeredButtons = async (
  pageState: PageStateHandler,
  buttons: HTMLButtonElement[],
  audioList: string[],
  currentTrialId?: string,
  disableButtons = true,
  pulseButtons = false,
) => {
  stopScheduledPlayback();
  const generation = playbackGeneration;
  staggerEnabled = true;

  const stimulusDuration = await pageState.getStimulusDurationMs();
  if (!stillCurrent(generation, currentTrialId)) return superseded();

  const buffers = await Promise.all(
    audioList.map(async (audioName) => {
      try {
        return (await jsPsych.pluginAPI.getAudioBuffer(choiceUri(audioName))) as AudioBuffer | null;
      } catch {
        return null;
      }
    }),
  );
  if (!stillCurrent(generation, currentTrialId)) return superseded();

  if (disableButtons) {
    for (const button of buttons) {
      button.classList.add(
        'lev-staggered-responses',
        'lev-staggered-disabled',
        'lev-staggered-grayscale',
        'lev-staggered-opacity',
      );
    }
  }

  replayEnableTimeout = setTimeout(() => {
    if (!stillCurrent(generation, currentTrialId)) return;
    pageState.disableReplayBtn();
  }, stimulusDuration + 110);
  taskStore('replayEnableTimeout', replayEnableTimeout);

  const audioContext = jsPsych.pluginAPI.audioContext();

  return await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled || !stillCurrent(generation, currentTrialId)) return;
      settled = true;
      for (const button of buttons) button.classList.remove('lev-staggered-disabled');
      pageState.enableReplayBtn();
      resolve();
    };

    if (!audioContext || buttons.length === 0) {
      finish();
      return;
    }

    let when = audioContext.currentTime + (stimulusDuration + 300) / 1000;
    buttons.forEach((button, index) => {
      const buffer = buffers[index];
      const startAt = when;
      when += buffer?.duration ?? 0;

      const revealDelay = Math.max(0, (startAt - audioContext.currentTime) * 1000);
      const revealTimeout = setTimeout(() => {
        if (!stillCurrent(generation, currentTrialId)) return;
        revealButton(button, pulseButtons);
        if (!buffer && index === buttons.length - 1) finish();
      }, revealDelay);
      revealTimeouts.push(revealTimeout);
      if (index === 0) {
        staggerTimeout = revealTimeout;
        taskStore('staggerTimeout', revealTimeout);
      }

      if (!buffer) return;

      const source = audioContext.createBufferSource();
      source.buffer = buffer;
      source.connect(audioContext.destination);
      source.onended = () => {
        try {
          source.disconnect();
        } catch {
          // Already disconnected.
        }
        if (index === buttons.length - 1) finish();
      };
      source.start(startAt);
      scheduledSources.push(source);
    });
  });
};

export const disableStagger = () => {
  staggerEnabled = false;
  stopScheduledPlayback();
};

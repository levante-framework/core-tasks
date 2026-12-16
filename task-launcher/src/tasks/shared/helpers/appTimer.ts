import { taskStore } from '../../../taskStore';
import { finishTaskEarly } from '../trials';
import { PageStateHandler } from './PageStateHandler';

// This feature allows the task configurator to set a time limit for the app,
// configured via url and store variable maxTime.
// Preload time is not included in the time limit

// buffer in milliseconds after presentation of stimulus to allow some time to answer
const RESPONSE_BUFFER = 2000;
// more than this amount of time must be left to show instructions
const INSTRUCTIONS_BUFFER = 10000;

export function getActiveTaskElapsedMs(): number {
  const startTime = taskStore().startTime;
  if (typeof startTime !== 'number') return 0;
  const accumulatedPauseMs = taskStore().taskTimerPausedMs ?? 0;
  const pauseBeganAt = taskStore().taskTimerPauseBeganAt;
  const currentPauseMs = typeof pauseBeganAt === 'number' ? Date.now() - pauseBeganAt : 0;
  return Date.now() - startTime - accumulatedPauseMs - currentPauseMs;
}

export function finalizeCurrentPauseSegment(): void {
  const pauseBeganAt = taskStore().taskTimerPauseBeganAt;
  if (typeof pauseBeganAt !== 'number') return;
  taskStore('taskTimerPausedMs', (taskStore().taskTimerPausedMs ?? 0) + (Date.now() - pauseBeganAt));
  taskStore('taskTimerPauseBeganAt', null);
}

export function beginTaskTimerPauseSegment(): void {
  if (taskStore().taskTimer != null) {
    clearTimeout(taskStore().taskTimer);
    taskStore('taskTimer', null);
  }
  taskStore('taskTimerPauseBeganAt', Date.now());
}

export function resumeTaskTimerAfterPauseSegment(): void {
  finalizeCurrentPauseSegment();

  const startTime = taskStore().startTime;
  if (typeof startTime !== 'number') {
    return;
  }

  const maxTimeInMilliseconds = Math.max(Number(taskStore().maxTime), 1) * 60000;
  const remainingMs = Math.max(0, maxTimeInMilliseconds - getActiveTaskElapsedMs());
  const timerId = setTimeout(() => {
    taskStore('maxTimeReached', true);
    clearTimeout(timerId);
  }, remainingMs);
  taskStore('taskTimer', timerId);
}

export const startAppTimer = (maxTimeInMinutes: number) => {
  // Minimum time is 1 minute
  const maxTimeInMilliseconds = Math.max(maxTimeInMinutes, 1) * 60000;

  taskStore('startTime', Date.now());
  taskStore('taskTimerPausedMs', 0);
  taskStore('taskTimerPauseBeganAt', null);

  const timerId = setTimeout(() => {
    taskStore('maxTimeReached', true);
    clearTimeout(timerId);
  }, maxTimeInMilliseconds);

  taskStore('taskTimer', timerId);
};

// function for ending the task if the next trial
// returns true if the experiment was ended early, false otherwise
export async function checkEndTaskEarly(timeRemaining: number, stimAudio: string | string[]): Promise<boolean> {
  const pageStateHandler = new PageStateHandler(stimAudio, false);
  let minTrialDuration = (await pageStateHandler.getStimulusDurationMs()) + RESPONSE_BUFFER;

  if (taskStore().nextStimulus.assessmentStage === 'instructions') {
    minTrialDuration += INSTRUCTIONS_BUFFER;
  }

  if (timeRemaining < minTrialDuration) {
    clearTimeout(taskStore().taskTimer);
    finishTaskEarly('timeOut');
    return true;
  }

  return false;
}

import { Cat } from '@bdelab/jscat';
//@ts-expect-error
import { getDevice } from '@bdelab/roar-utils';
import { initJsPsych } from 'jspsych';
import '../i18n/i18n';
import { taskStore } from '../taskStore';

export const isTouchScreen = getDevice() === 'mobile';

export let cat: any;

function resolvePriorSd(priorSd: number): number {
  return Number.isFinite(priorSd) && priorSd > 0 ? priorSd : 1;
}

function validatePriorMean(priorMean: number, minTheta: number, maxTheta: number): number {
  return Number.isFinite(priorMean) && priorMean >= minTheta && priorMean <= maxTheta ? priorMean : 0;
}

export const initializeCat = (minTheta = -6, maxTheta = 6, method = 'MLE') => {
  const theta = validatePriorMean(taskStore().startingTheta || 0, minTheta, maxTheta);
  const useEapPrior = method.toLowerCase() === 'eap';

  cat = new Cat({
    method,
    minTheta,
    maxTheta,
    theta,
    itemSelect: taskStore().itemSelect,
    ...(useEapPrior && {
      priorDist: 'norm',
      priorPar: [theta, resolvePriorSd(taskStore().priorSd)],
    }),
  });
};

export const jsPsych = initJsPsych({
  on_data_update: () => {},
});

window.initJsPsych = jsPsych;

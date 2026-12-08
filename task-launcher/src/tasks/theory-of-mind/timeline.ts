import 'regenerator-runtime/runtime';
import { taskStore } from '../../taskStore';
// setup
import {
  batchMediaAssets,
  createPreloadTrials,
  getRealTrials,
  initTimeline,
  initTrialSaving,
  prepareMultiBlockCat,
  reportCorpusValidationErrors,
} from '../shared/helpers';
import { preloadSharedAudio } from '../shared/helpers/preloadSharedAudio';
// trials
import {
  afcStimulusTemplate,
  enterFullscreen,
  exitFullscreen,
  fixationOnly,
  setupDownex,
  setupStimulus,
  setupStimulusFromStoryGroup,
  taskFinished,
} from '../shared/trials';
import { initializeCat, jsPsych } from '../taskSetup';
import { getLayoutConfig } from './helpers/config';
import { prepareStoryGroups, prepareTomCorpus } from './helpers/prepareTomCorpus';

export default function buildTOMTimeline(
  config: Record<string, any>,
  mediaAssets: MediaAssetsType,
  allowDownex: boolean,
) {
  initTrialSaving(config);
  // guard against downex items not being present in corpus before downex is enabled
  const hasDownexItems = taskStore().corpora.downex.length > 0;
  const downex = taskStore().heavyInstructions && allowDownex && hasDownexItems;
  const initialTimeline = initTimeline(config, enterFullscreen);
  const translations: Record<string, string> = taskStore().translations;
  const validationErrorMap: Record<string, string> = {};
  const runCat = taskStore().runCat;

  const corpus: StimulusType[] = downex ? taskStore().corpora.downex : taskStore().corpora.stimulus;
  // order matters: first trial is task intro, second is block transition
  const fillerTrialIds = downex ? ['ToM-intro-downex', 'ToM-transition-downex'] : ['ToM-intro', 'ToM-transition'];

  const layoutConfigMap: Record<string, LayoutConfigType> = {};
  for (const c of corpus) {
    const { itemConfig, errorMessages } = getLayoutConfig(c, translations, mediaAssets, runCat, fillerTrialIds);
    layoutConfigMap[c.itemId] = itemConfig;
    if (errorMessages.length) {
      validationErrorMap[c.itemId] = errorMessages.join('; ');
    }
  }

  reportCorpusValidationErrors(validationErrorMap);

  // does not matter if trial has properties that don't belong to that type
  const trialConfig = {
    trialType: 'audio',
    responseAllowed: true,
    promptAboveButtons: true,
    task: config.task,
    layoutConfigMap,
    terminateCat: false,
  };

  const initialPreload = preloadSharedAudio();
  const timeline = [initialPreload, initialTimeline];

  const blockList: StimulusType[][] = prepareMultiBlockCat(corpus, false);
  const fillerTrials = prepareTomCorpus(blockList, runCat, fillerTrialIds);
  const storyGroups = prepareStoryGroups(corpus, runCat);

  const batchedMediaAssets = batchMediaAssets(
    mediaAssets,
    runCat && storyGroups !== undefined ? storyGroups : blockList,
    ['item', 'answer', 'distractors'],
    ['audioFile', 'distractors'], // we need to preload audio for the staggered buttons
  );

  let currPreloadBatch = 0;

  // function to preload assets in batches at the beginning of each task block
  function preloadBlock() {
    timeline.push(createPreloadTrials(batchedMediaAssets[currPreloadBatch]).default);
    currPreloadBatch++;
  }

  const stimulusBlock = (trial?: StimulusType) => {
    return {
      timeline: [afcStimulusTemplate(trialConfig, trial)],
      // true = execute normally, false = skip
      conditional_function: () => {
        if (taskStore().skipCurrentTrial) {
          taskStore('skipCurrentTrial', false);
          return false;
        }

        // filter trials to only the current branch of the story
        const stim = trial || taskStore().nextStimulus;
        return !stim.storyBranch || stim.storyBranch === taskStore().currentStoryBranch;
      },
    };
  };

  const stimulusBlockCat = (currentStoryGroup: number) => {
    return {
      timeline: [{ ...fixationOnly, stimulus: '' }, afcStimulusTemplate(trialConfig)],
      conditional_function: () => {
        return currentStoryGroup === taskStore().currentStoryGroup;
      },
    };
  };

  taskStore('totalTestTrials', getRealTrials(corpus));
  if (runCat) {
    const numberOfStories = taskStore().numberOfStories;
    // We can't know in advance how many trials will be in each story, so we set an arbitrarily high number
    const upperTrialLimitPerStory = 50;

    for (let i = 0; i < numberOfStories; i++) {
      preloadBlock();

      if (i === 0) {
        timeline.push({ ...fixationOnly, stimulus: '' });
        timeline.push(stimulusBlock(fillerTrials?.taskIntro));
      } else {
        timeline.push({ ...fixationOnly, stimulus: '' });
        timeline.push(stimulusBlock(fillerTrials?.blockTransition));
      }

      timeline.push({ ...setupStimulusFromStoryGroup(i !== 3 && !downex), stimulus: '' });

      for (let j = 0; j < upperTrialLimitPerStory; j++) {
        timeline.push(stimulusBlockCat(i));
      }
    }
  } else {
    blockList.forEach((block: StimulusType[]) => {
      preloadBlock();

      for (let i = 0; i < block.length; i++) {
        timeline.push({ ...(downex ? setupDownex : setupStimulus), stimulus: '' });
        timeline.push(stimulusBlock());
      }
    });
  }

  initializeCat(-8, 6, 'EAP');

  timeline.push(taskFinished());
  timeline.push(exitFullscreen);

  return { jsPsych, timeline };
}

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
  removeFromSequentialTrials,
  reportCorpusValidationErrors,
  selectNextSequentialTrial,
} from '../shared/helpers';
import { resetStorySelectionRng } from '../shared/helpers/getStimulus';
import { preloadSharedAudio } from '../shared/helpers/preloadSharedAudio';
// trials
import {
  afcStimulusTemplate,
  enterFullscreen,
  exitFullscreen,
  fixationOnly,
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
  resetStorySelectionRng();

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
    const { itemConfig, errorMessages } = getLayoutConfig(
      c,
      translations,
      mediaAssets,
      runCat || downex,
      fillerTrialIds,
    );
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

  const initialPreload = downex ? createPreloadTrials(mediaAssets).default : preloadSharedAudio();
  const timeline = [initialPreload, initialTimeline];

  const blockList: StimulusType[][] = prepareMultiBlockCat(corpus, false);
  let fillerTrials: { taskIntro: StimulusType | undefined; blockTransition: StimulusType | undefined } | null = null;
  if (runCat || downex) {
    fillerTrials = prepareTomCorpus(blockList, downex, fillerTrialIds);
  }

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
      },
    };
  };

  const stimulusBlockCat = (downex: boolean) => {
    return {
      timeline: [{ ...fixationOnly, stimulus: '' }, afcStimulusTemplate(trialConfig)],
      conditional_function: () => {
        // filter trials to only the current branch of the story
        const stim = taskStore().nextStimulus;
        const storyBranchMatches = !stim.storyBranch || stim.storyBranch === taskStore().currentStoryBranch;
        const run = downex ? storyBranchMatches : true;

        if (!run) {
          // we still need to advance to the next trial even though we're skipping this trial
          removeFromSequentialTrials(stim.itemId);
          const nextTrials = taskStore().sequentialTrials.filter((trial: StimulusType) => {
            return trial.block_index === stim.block_index;
          });

          selectNextSequentialTrial(nextTrials);
        }
        return run;
      },
    };
  };

  // downex draws one story from corpora.downex per iteration, so never request more than exist.
  if (downex) {
    taskStore('numberOfStories', Math.min(taskStore().numberOfStories, taskStore().corpora.downex.length));
  }

  // Story runs draw one story at a time. setPersonalStoryTotal fills in this child's total when
  // the last story is chosen. Until then the 80% check cannot pass.
  taskStore('totalTestTrials', runCat || downex ? Number.MAX_SAFE_INTEGER : getRealTrials(corpus));
  if (runCat || downex) {
    const numberOfStories = taskStore().numberOfStories;
    for (let i = 0; i < numberOfStories; i++) {
      // downex trials are entirely randomized, so they cannot be preloaded in batches
      if (!downex) {
        preloadBlock();
      }

      if (i === 0) {
        timeline.push({ ...fixationOnly, stimulus: '' });
        timeline.push(stimulusBlock(fillerTrials?.taskIntro));
      } else {
        timeline.push({ ...fixationOnly, stimulus: '' });
        timeline.push(stimulusBlock(fillerTrials?.blockTransition));
      }

      timeline.push({
        ...setupStimulusFromStoryGroup(i !== 3 && !downex, downex ? 'downex' : 'stimulus'),
        stimulus: '',
      });

      const thisStoryLoop = {
        timeline: [stimulusBlockCat(downex)],
        loop_function: () => {
          const remainingTrialsInStory = taskStore().sequentialTrials.filter((trial: StimulusType) => {
            return trial.block_index === taskStore().nextStimulus.block_index;
          });

          return remainingTrialsInStory.length > 0;
        },
      };

      timeline.push(thisStoryLoop);
    }
  } else {
    blockList.forEach((block: StimulusType[]) => {
      preloadBlock();

      for (let i = 0; i < block.length; i++) {
        timeline.push({ ...setupStimulus, stimulus: '' });
        timeline.push(stimulusBlock());
      }
    });
  }

  initializeCat(-8, 6, 'EAP');

  timeline.push(taskFinished());
  timeline.push(exitFullscreen);

  return { jsPsych, timeline };
}

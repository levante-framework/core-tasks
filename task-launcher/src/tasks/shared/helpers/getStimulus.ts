import { mediaAssets } from '../../..';
import { taskStore } from '../../../taskStore';
import { Logger } from '../../../utils/logger';
import { cat, jsPsych } from '../../taskSetup';
import { checkEndTaskEarly, getActiveTaskElapsedMs } from './appTimer';
import { camelize } from './camelize';
import { computeStoryInformation } from './computeFisher';
import { withCatGuessing } from './getCorpus';

type StoryWithInformation = {
  story: StimulusType[];
  information: number;
};

// This function reads the corpus, calls the adaptive algorithm to select
// the next item, stores it in a session variable, and removes it from the corpus
// corpusType is the name of the subTask's corpus within corpusLetterAll[]

export const getStimulus = (
  corpusType: string,
  blockNumber?: number,
  storyGroup?: number,
  storySelection?: 'random' | 'information',
) => {
  let itemSuggestion: any;
  const corpus = taskStore().corpora;
  let selectionPool: StimulusType[] = corpus[corpusType];

  function selectAtRandom(selectionPool: StimulusType[]): void {
    const nextItem = selectionPool[Math.floor(Math.random() * selectionPool.length)];
    const remainingStimuli = corpus[corpusType].filter((stimulus: StimulusType) => stimulus.itemId !== nextItem.itemId);

    itemSuggestion = {
      nextStimulus: nextItem,
      remainingStimuli: remainingStimuli,
    };
  }

  if (blockNumber != null) {
    const blockStimuli = corpus[corpusType][blockNumber];
    if (blockStimuli?.length > 0) {
      // if block number is specified, get next item from only the indicated block of the corpus
      selectionPool = blockStimuli;
    } else {
      Logger.getInstance().error(`Block ${blockNumber} not found in corpus`);
    }
  } else if (storyGroup != null) {
    const storyGroupStimuli = corpus[corpusType].filter((stimulus: StimulusType) => stimulus.storyGroup === storyGroup);
    if (storyGroupStimuli?.length > 0) {
      // if story group is specified (only for ToM), get next item from only the indicated story group of the corpus
      selectionPool = storyGroupStimuli;
    } else {
      Logger.getInstance().error(`Story group ${storyGroup} not found in corpus`);
    }
  }

  if (storySelection === 'random') {
    const nextItem = selectionPool[Math.floor(Math.random() * selectionPool.length)];
    const remainingStimuli = corpus[corpusType].filter((stimulus: StimulusType) => stimulus.itemId !== nextItem.itemId);

    itemSuggestion = {
      nextStimulus: nextItem,
      remainingStimuli: remainingStimuli,
    };
  } else if (storySelection === 'information') {
    const informationSelectionPool = selectionPool;
    const storiesInPool: StoryWithInformation[] = [];
    for (const stimulus of selectionPool) {
      if (stimulus.block_index != null) {
        const story = [
          stimulus,
          ...taskStore().sequentialTrials.filter((trial: StimulusType) => trial.block_index === stimulus.block_index),
        ];
        const information = computeStoryInformation(story, cat.theta);
        storiesInPool.push({ story, information });
      }
    }

    if (storiesInPool.length === 0) {
      Logger.getInstance().error('No stories with information scores in selection pool');
    } else if (storyGroup != null) {
      const topStories = [...storiesInPool]
        .sort((a, b) => b.information - a.information)
        .slice(0, Math.min(2, storiesInPool.length));
      const topBlockIndices = new Set(topStories.map((s) => s.story[0].block_index));
      selectionPool = informationSelectionPool.filter((stimulus) => topBlockIndices.has(stimulus.block_index));

      if (selectionPool.length === 0) {
        Logger.getInstance().error('No stimuli matched top-information stories in selection pool');
      } else {
        selectAtRandom(selectionPool);
      }
    } else {
      const maxInformation = Math.max(...storiesInPool.map((story) => story.information));
      const highestInformation = storiesInPool.find((story) => story.information === maxInformation);

      if (highestInformation) {
        const nextItem = selectionPool.find(
          (stimulus) => stimulus.block_index === highestInformation.story[0].block_index,
        );
        if (nextItem) {
          itemSuggestion = {
            nextStimulus: nextItem,
            remainingStimuli: selectionPool.filter((stimulus) => stimulus.itemId !== nextItem.itemId),
          };
        } else {
          Logger.getInstance().error(
            `Highest-information story block_index ${highestInformation.story[0].block_index} not found in selection pool`,
          );
        }
      }
    }

    if (!itemSuggestion) {
      Logger.getInstance().error('Information-based story selection failed; falling back to random selection');
      if (informationSelectionPool.length > 0) {
        selectAtRandom(informationSelectionPool);
      }
    }
  } else {
    itemSuggestion = cat.findNextItem(withCatGuessing(selectionPool));
  }

  const stimAudio = itemSuggestion.nextStimulus.audioFile;
  if (typeof stimAudio === 'string') {
    if (stimAudio && !mediaAssets.audio[camelize(stimAudio)]) {
      console.warn('Trial skipped. Audio file not found:', stimAudio);
      taskStore('skipCurrentTrial', true);
      // ends the setup timeline
      jsPsych.endCurrentTimeline();
    }
  } else {
    const audioAssets = stimAudio.map((audio: string) => camelize(audio));
    if (audioAssets.some((audioAsset: string) => !mediaAssets.audio[audioAsset])) {
      console.warn('Trial skipped. Audio file(s) not found:', audioAssets);
      taskStore('skipCurrentTrial', true);
      // ends the setup timeline
      jsPsych.endCurrentTimeline();
    }
  }

  // end task if there is not enough time to display next stimulus
  const maxTimeInMilliseconds = taskStore().maxTime * 60000;
  const timeElapsed = getActiveTaskElapsedMs();
  const timeRemaining = maxTimeInMilliseconds - timeElapsed;

  const resumeUnlessExperimenterPaused = () => {
    if (!taskStore().isPaused) jsPsych.resumeExperiment();
  };

  // pause the experiment while we asynchronously check whether there is enough
  // time for the next trial, so a live trial can't start (and be aborted) mid-check
  jsPsych.pauseExperiment();
  void checkEndTaskEarly(timeRemaining, stimAudio)
    .then(() => {
      resumeUnlessExperimenterPaused();
    })
    .catch((error) => {
      // fail open so a buffer-load error can't leave the task paused forever
      console.error('checkEndTaskEarly failed:', error);
      resumeUnlessExperimenterPaused();
    });

  // store the item for use in the trial
  taskStore('nextStimulus', itemSuggestion.nextStimulus);

  if (itemSuggestion.nextStimulus.assessmentStage === 'practice_response') {
    taskStore('testPhase', false);
  }

  // update the corpus with the remaining unused items
  if (blockNumber != null) {
    corpus[corpusType][blockNumber] = itemSuggestion.remainingStimuli;
  } else {
    corpus[corpusType] = itemSuggestion.remainingStimuli;
  }
  taskStore('corpora', corpus);
};

import { mediaAssets } from '../../..';
import { taskStore } from '../../../taskStore';
import { cat, jsPsych } from '../../taskSetup';
import { checkEndTaskEarly, getActiveTaskElapsedMs } from './appTimer';
import { camelize } from './camelize';
import { withCatGuessing } from './getCorpus';

// This function reads the corpus, calls the adaptive algorithm to select
// the next item, stores it in a session variable, and removes it from the corpus
// corpusType is the name of the subTask's corpus within corpusLetterAll[]

export const getStimulus = (corpusType: string, blockNumber?: number, storyGroup?: number, randomize = false) => {
  let itemSuggestion: any;
  const corpus = taskStore().corpora;
  // Non-adaptive runs have no difficulty values, so jsCAT would rank their items by chance level
  // instead of keeping the corpus order. 'fixed' takes items in the order given.
  const itemSelect = taskStore().runCat ? undefined : 'fixed';

  if (blockNumber != null) {
    // if block number is specified, get next item from only the indicated block of the corpus
    itemSuggestion = cat.findNextItem(withCatGuessing(corpus[corpusType][blockNumber]), itemSelect);
  } else if (storyGroup != null) {
    // if story group is specified (only for ToM), get next item from only the indicated story group of the corpus
    const storyGroupStimuli = corpus[corpusType].filter((stimulus: StimulusType) => stimulus.storyGroup === storyGroup);

    if (randomize) {
      const nextItem = storyGroupStimuli[Math.floor(Math.random() * storyGroupStimuli.length)];
      const remainingStimuli = corpus[corpusType].filter(
        (stimulus: StimulusType) => stimulus.itemId !== nextItem.itemId,
      );

      itemSuggestion = {
        nextStimulus: nextItem,
        remainingStimuli: remainingStimuli,
      };
    } else {
      itemSuggestion = cat.findNextItem(withCatGuessing(storyGroupStimuli), itemSelect);
    }
  } else if (randomize) {
    const corpusStimuli = corpus[corpusType];
    const nextItem = corpusStimuli[Math.floor(Math.random() * corpusStimuli.length)];
    const remainingStimuli = corpusStimuli.filter((stimulus: StimulusType) => stimulus.itemId !== nextItem.itemId);

    itemSuggestion = {
      nextStimulus: nextItem,
      remainingStimuli: remainingStimuli,
    };
  } else {
    itemSuggestion = cat.findNextItem(withCatGuessing(corpus[corpusType]), itemSelect);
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

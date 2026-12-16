import seedrandom from 'seedrandom';
import { mediaAssets } from '../../..';
import { taskStore } from '../../../taskStore';
import { Logger } from '../../../utils/logger';
import { cat, jsPsych } from '../../taskSetup';
import { checkEndTaskEarly, getActiveTaskElapsedMs } from './appTimer';
import { camelize } from './camelize';
import { withCatGuessing } from './getCorpus';
import { buildStoryCandidates, type StorySelectionCandidate } from './storySelectionMetadata';

type ItemSuggestion = {
  nextStimulus: StimulusType;
  remainingStimuli: StimulusType[];
};

// rng for story selection in theory of mind
let rng: (() => number) | undefined;
let rngSeed: string | undefined;

export function resetStorySelectionRng() {
  rng = undefined;
  rngSeed = undefined;
}

function selectTheoryOfMindStimulus(
  selectionPool: StimulusType[],
  corpus: Record<string, StimulusType[]>,
  corpusType: string,
  storyGroup: number | undefined,
  storySelection: 'random' | 'information' | undefined,
): { itemSuggestion?: ItemSuggestion; storySelectionCandidates?: StorySelectionCandidate[] } {
  if (selectionPool.length === 0) {
    throw new Error('Theory of mind stimulus selection pool is empty');
  }

  let itemSuggestion: ItemSuggestion | undefined;
  let storySelectionCandidates: StorySelectionCandidate[] | undefined;

  function selectAtRandom(pool: StimulusType[]): void {
    const nextItem = pool[Math.floor(rng() * pool.length)];
    const remainingStimuli = corpus[corpusType].filter((stimulus: StimulusType) => stimulus.itemId !== nextItem.itemId);

    itemSuggestion = {
      nextStimulus: nextItem,
      remainingStimuli: remainingStimuli,
    };
  }

  if (taskStore().runCat || corpusType === 'downex') {
    if (storySelection === 'information') {
      const informationSelectionPool = selectionPool;
      storySelectionCandidates = buildStoryCandidates(selectionPool, cat.theta);

      if (storySelectionCandidates.length === 0 || storySelectionCandidates.every((story) => story.information === 0)) {
        Logger.getInstance().capture('No stories with non-zero information scores in selection pool');
      } else if (storyGroup != null) {
        const topStories = [...storySelectionCandidates]
          .sort((a, b) => b.information - a.information)
          .slice(0, Math.min(2, storySelectionCandidates.length));
        const topBlockIndices = new Set(topStories.map((s) => s.story));

        const narrowedPool = informationSelectionPool.filter((stimulus) => topBlockIndices.has(stimulus.block_index));
        if (narrowedPool.length === 0) {
          Logger.getInstance().error('No stimuli matched top-information stories in selection pool');
        } else {
          selectAtRandom(narrowedPool);
        }
      } else {
        const maxInformation = Math.max(...storySelectionCandidates.map((story) => story.information));
        const highestInformation = storySelectionCandidates.find((story) => story.information === maxInformation);

        if (highestInformation) {
          const nextItem = selectionPool.find((stimulus) => stimulus.block_index === highestInformation.story);
          if (nextItem) {
            itemSuggestion = {
              nextStimulus: nextItem,
              remainingStimuli: selectionPool.filter((stimulus) => stimulus.itemId !== nextItem.itemId),
            };
          } else {
            Logger.getInstance().error(
              `Highest-information story block_index ${highestInformation.story} not found in selection pool`,
            );
          }
        }
      }

      if (!itemSuggestion) {
        Logger.getInstance().capture('Information-based story selection failed; falling back to random selection');
        if (informationSelectionPool.length > 0) {
          selectAtRandom(informationSelectionPool);
        }
      }
    } else {
      storySelectionCandidates = buildStoryCandidates(selectionPool, cat.theta);

      const nextItem = selectionPool[Math.floor(rng() * selectionPool.length)];
      const remainingStimuli = corpus[corpusType].filter(
        (stimulus: StimulusType) => stimulus.itemId !== nextItem.itemId,
      );

      itemSuggestion = {
        nextStimulus: nextItem,
        remainingStimuli: remainingStimuli,
      };
    }
  } else {
    itemSuggestion = cat.findNextItem(withCatGuessing(selectionPool));
  }

  return { itemSuggestion, storySelectionCandidates };
}

// This function reads the corpus, calls the adaptive algorithm to select
// the next item, stores it in a session variable, and removes it from the corpus
// corpusType is the name of the subTask's corpus within corpusLetterAll[]

export const getStimulus = (
  corpusType: string,
  blockNumber?: number,
  storyGroup?: number,
  storySelection?: 'random' | 'information',
) => {
  const thisRunSeed = taskStore().randomStorySelectionSeed;
  if (!rng || thisRunSeed !== rngSeed) {
    rng = seedrandom(thisRunSeed);
    rngSeed = thisRunSeed;
  }

  const corpus = taskStore().corpora;
  let selectionPool: StimulusType[] = corpus[corpusType];
  let itemSuggestion: ItemSuggestion | undefined;
  let storySelectionCandidates: StorySelectionCandidate[] | undefined;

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

  if (taskStore().task === 'theory-of-mind') {
    const tomSelection = selectTheoryOfMindStimulus(selectionPool, corpus, corpusType, storyGroup, storySelection);
    itemSuggestion = tomSelection.itemSuggestion;
    storySelectionCandidates = tomSelection.storySelectionCandidates;

    const chosenBlockIndex = itemSuggestion?.nextStimulus?.block_index;

    if (
      (storySelection === 'random' || storySelection === 'information') &&
      storySelectionCandidates &&
      chosenBlockIndex != null
    ) {
      taskStore('storySelectionMetadata', {
        storySlot: taskStore().currentStoryGroup,
        storyGroup,
        thetaEstimate: cat.theta,
        thetaSE: cat.seMeasurement,
        candidates: storySelectionCandidates,
        chosenStory: chosenBlockIndex,
        thisRunSeed,
      });
    }
  } else {
    itemSuggestion = cat.findNextItem(withCatGuessing(selectionPool));
  }

  if (!itemSuggestion) {
    throw new Error('Stimulus selection did not return an item');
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

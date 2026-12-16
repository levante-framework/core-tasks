import { taskStore } from '../../../taskStore';
import { computeStoryInformation } from './computeFisher';

export type StorySelectionCandidate = {
  story: number;
  information: number;
};

export type StorySelectionMetadata = {
  storySlot: number;
  storyGroup?: number;
  thetaEstimate: number;
  thetaSE: number;
  candidates: StorySelectionCandidate[];
  chosenStory: number;
  seed?: number;
};

export function buildStoryCandidates(selectionPool: StimulusType[], theta: number): StorySelectionCandidate[] {
  const candidates: StorySelectionCandidate[] = [];

  for (const stimulus of selectionPool) {
    if (stimulus.block_index == null) {
      continue;
    }

    const story = [
      stimulus,
      ...taskStore().sequentialTrials.filter((trial: StimulusType) => trial.block_index === stimulus.block_index),
    ];

    candidates.push({
      story: stimulus.block_index,
      information: computeStoryInformation(story, theta),
    });
  }

  return candidates;
}

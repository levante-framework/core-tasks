import { taskStore } from '../../../taskStore';

export function removeFromSequentialTrials(itemId: string): void {
  taskStore(
    'sequentialTrials',
    taskStore().sequentialTrials.filter((trial: StimulusType) => trial.itemId !== itemId),
  );
}

// selects the next trial in a block of sequential trials
export function selectNextSequentialTrial(nextTrials: StimulusType[]): void {
  if (nextTrials.length === 0) {
    // increment the current story for ToM if we've reached the end of the block
    if (taskStore().task === 'theory-of-mind') {
      taskStore('currentStoryGroup', taskStore().currentStoryGroup + 1);
    }

    return;
  }

  taskStore('nextStimulus', nextTrials[0]);
}

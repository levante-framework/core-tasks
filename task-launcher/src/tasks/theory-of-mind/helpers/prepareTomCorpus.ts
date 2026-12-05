import { taskStore } from '../../../taskStore';

export function prepareTomCorpus(blockList: StimulusType[][], fCat: boolean) {
  if (!fCat) {
    return null;
  }

  const downex = taskStore().heavyInstructions;

  const taskIntro = blockList
    .flat()
    .find((trial: StimulusType) => trial.itemId === `ToM-intro${downex ? '-downex' : ''}`);
  const blockTransition = blockList
    .flat()
    .find((trial: StimulusType) => trial.itemId === `ToM-transition${downex ? '-downex' : ''}`);

  blockList.forEach((block: StimulusType[], index: number) => {
    blockList[index] = block.filter(
      (trial: StimulusType) =>
        trial.itemId !== `ToM-intro${downex ? '-downex' : ''}` &&
        trial.itemId !== `ToM-transition${downex ? '-downex' : ''}`,
    );
  });

  const sequentialTrials: StimulusType[] = [];
  const newCorpus: StimulusType[] = [];

  blockList.forEach((block: StimulusType[]) => {
    const firstTrial = block[0];
    const remainingTrials = block.slice(1);

    newCorpus.push(firstTrial);
    sequentialTrials.push(...remainingTrials);
  });

  taskStore('sequentialTrials', sequentialTrials);
  taskStore('corpora', { stimulus: newCorpus });

  return {
    taskIntro: taskIntro,
    blockTransition: blockTransition,
  };
}

export function prepareStoryGroups(corpus: StimulusType[], fCat: boolean) {
  if (!fCat) {
    return;
  }

  const storyGroups: StimulusType[][] = [];

  for (let i = 0; i < taskStore().numberOfStories; i++) {
    storyGroups.push([]);
  }

  corpus.forEach((trial: StimulusType) => {
    if (!trial) {
      return;
    }

    // Fall back to the first group for trials with a missing/invalid storyGroup (e.g. NaN).
    const group = storyGroups[trial.storyGroup ?? 0] ?? storyGroups[0];
    group.push(trial);
  });

  return storyGroups;
}

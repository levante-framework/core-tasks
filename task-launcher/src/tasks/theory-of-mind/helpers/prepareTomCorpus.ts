import { taskStore } from '../../../taskStore';

export function prepareTomCorpus(blockList: StimulusType[][], useDownexCorpus: boolean, fillerTrialIds: string[]) {
  const taskIntro = blockList.flat().find((trial: StimulusType) => trial.itemId === fillerTrialIds[0]);
  const blockTransition = blockList.flat().find((trial: StimulusType) => trial.itemId === fillerTrialIds[1]);

  blockList.forEach((block: StimulusType[], index: number) => {
    blockList[index] = block.filter((trial: StimulusType) => !fillerTrialIds.includes(trial.itemId));
  });

  const sequentialTrials: StimulusType[] = [];
  const newCorpus: StimulusType[] = [];

  blockList.forEach((block: StimulusType[]) => {
    if (block.length === 0) {
      return;
    }

    const firstTrial = block[0];
    const remainingTrials = block.slice(1);

    newCorpus.push(firstTrial);
    sequentialTrials.push(...remainingTrials);
  });

  taskStore('sequentialTrials', sequentialTrials);
  const corpusKey = useDownexCorpus ? 'downex' : 'stimulus';
  taskStore('corpora', { ...taskStore().corpora, [corpusKey]: newCorpus });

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

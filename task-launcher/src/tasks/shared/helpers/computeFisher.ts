import { Logger } from '../../../utils/logger';

function computeFisher(item: StimulusType, theta: number) {
  const a: number = Number(item.discrimination);
  const b: number = Number(item.difficulty);
  const c: number = Number(item.chance_level);

  const l = 1 / (1 + Math.exp(-a * (theta - b)));
  const p = c + (1 - c) * l;
  const i = ((a * a * ((1 - c) * (1 - c) * l * l * (1 - l) * (1 - l))) / p) * (1 - p);

  if (p === 0 || p === 1) {
    return 0;
  }

  return i;
}

// story information is average fisher information for all scored trials in the story
export function computeStoryInformation(story: StimulusType[], theta: number) {
  const storyBlockIndex = story[0].block_index;

  story = story.filter((item: StimulusType) => {
    return (
      Number.isFinite(Number(item.difficulty)) &&
      Number.isFinite(Number(item.discrimination)) &&
      Number.isFinite(Number(item.chance_level)) &&
      item.assessmentStage === 'test_response'
    );
  });

  if (story.length === 0) {
    return 0;
  }

  const information = story.reduce((acc, item) => acc + computeFisher(item, theta), 0) / story.length;

  return information;
}

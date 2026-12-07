function computeFisher(item: StimulusType, theta: number) {
  const a: number = Number(item.discrimination);
  const b: number = Number(item.difficulty);
  const c: number = Number(item.chanceLevel);

  const l = 1 / (1 + Math.exp(-a * (theta - b)));
  const p = c + (1 - c) * l;
  const i = (a * a * ((1 - c) * (1 - c) * l * l * (1 - l) * (1 - l))) / (p * (1 - p));

  if (p === 0 || p === 1) {
    return 0;
  }

  return i;
}

// story information is sum of fisher information for all scored trials in the story
export function computeStoryInformation(story: StimulusType[], theta: number) {
  story = story.filter((item: StimulusType) => {
    return (
      Number.isFinite(Number(item.difficulty)) &&
      Number.isFinite(Number(item.discrimination)) &&
      Number.isFinite(Number(item.chanceLevel)) &&
      item.assessmentStage === 'test_response'
    );
  });

  const information = story.reduce((acc, item) => acc + computeFisher(item, theta), 0);

  return information;
}

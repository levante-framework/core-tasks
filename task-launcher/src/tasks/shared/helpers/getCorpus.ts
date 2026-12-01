// Required to use top level await
import 'regenerator-runtime/runtime';
import '../../../i18n/i18n';
import _toNumber from 'lodash/toNumber';
import Papa from 'papaparse';
import { taskStore } from '../../../taskStore';
import { Logger } from '../../../utils/logger';
import { camelize } from './camelize';
import { getChildSurveyResponses } from './childSurveyResponses';
import { getBucketName } from './getBucketName';
import { shuffleStimulusTrials } from './randomizeStimulusBlocks';
import { stringToNumberArray } from './stringToNumArray';

type ParsedRowType = {
  source: string;
  block_index: string;
  task: string;
  prompt: string;
  item: string | number[];
  origItemNum: string;
  orig_item_num: string;
  trialType: string;
  image: string | string[];
  timeLimit: string;
  answer: string | number;
  assessmentStage: string;
  chanceLevel: number;
  itemId: string;
  distractors: number[] | string[];
  audioFile: string | string[];
  // difficulty must be undefined to avoid running cat
  difficulty: string;
  d: string;
  trial_type: string;
  required_selections: string;
  requiredSelections?: number;
  time_limit: string;
  assessment_stage: string;
  chance_level: string;
  item_id: string;
  item_uid: string;
  response_alternatives: string;
  audio_file: string | string[];
  randomize?: string;
  trial_num: number;
  downex?: string;
  block_threshold?: number;
  story_group?: number;
  discrimination: string;
  feedback_item_ids?: string;
  device?: string;
  response_branches?: string;
  story_branch?: string;
  animation_types?: string;
  animation_targets?: string;
  animation_triggers?: string;
};

function parseCommaSeparated(value?: string): string[] | undefined {
  if (value == null || value === '') {
    return undefined;
  }
  return value.split(',').map((item) => item.trim());
}

function parseAnimationTriggers(
  value?: string,
): Pick<StimulusType, 'animationTimestamps' | 'animationAudioTriggers'> | null {
  const parts = parseCommaSeparated(value);
  if (!parts?.length) {
    return null;
  }

  const numbers = parts.map((part) => Number(part));
  const allIntegers = parts.every((part, index) => part !== '' && Number.isInteger(numbers[index]));

  if (allIntegers) {
    return { animationTimestamps: numbers };
  }

  return { animationAudioTriggers: parts };
}

type TransformedCorpus = {
  stimulusData: StimulusType[];
  downexData: StimulusType[];
  totalTrials: number;
  totalDownexTrials: number;
};

function writeItem(row: ParsedRowType) {
  if (row.task === 'math' && row.trial_type.includes('Number Line')) {
    const splitArr = (row.item as string).split(',');
    return splitArr.map((el) => _toNumber(el));
  } else if ((row.item as string).includes(',') && row.task === 'theory-of-mind') {
    return (row.item as string).split(',').map((el) => el.trim());
  }

  return row.item;
}

function writeResponseBranches(row: ParsedRowType): Record<string, string> | undefined {
  if (row.response_branches != null && row.response_branches !== '' && row.task === 'theory-of-mind') {
    const parts = (row.response_branches as string).trim().split(',');
    const branches: Record<string, string> = {};
    parts.forEach((part) => {
      const [key, value] = part.split(':').map((item) => item.trim());
      branches[key] = value;
    });
    return branches;
  }
}

function containsLettersOrSlash(str: string) {
  return /[a-zA-Z/]/.test(str);
}

/** Guessing parameter used when a corpus has no chance level. jsCAT 5.x otherwise assumes 0. */
export const DEFAULT_CHANCE_LEVEL = 0.5;

// item discrimination when a corpus cell is missing or not a finite number
export const DEFAULT_DISCRIMINATION = 1;

/**
 * Chance level for CAT scoring and item selection.
 * Uses the corpus cell when it is a finite number, including 0.
 * A missing `chance_level` / `chanceLevel` column, a blank cell, or a task with no corpus falls back to 0.5.
 */
export function resolveChanceLevel(value: unknown): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : DEFAULT_CHANCE_LEVEL;
  }
  if (value == null) {
    return DEFAULT_CHANCE_LEVEL;
  }
  const text = String(value).trim();
  if (text === '') {
    return DEFAULT_CHANCE_LEVEL;
  }
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : DEFAULT_CHANCE_LEVEL;
}

/**
 * Discrimination for CAT scoring and item selection.
 * Uses the corpus cell when it is a finite number.
 * A missing `discrimination` column, a blank cell, or non-numeric text falls back to 1.
 */
export function resolveDiscrimination(value: unknown): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : DEFAULT_DISCRIMINATION;
  }
  if (value == null) {
    return DEFAULT_DISCRIMINATION;
  }
  const text = String(value).trim();
  if (text === '') {
    return DEFAULT_DISCRIMINATION;
  }
  const parsed = parseFloat(text);
  return Number.isFinite(parsed) ? parsed : DEFAULT_DISCRIMINATION;
}

function rawChanceLevel(row: ParsedRowType): unknown {
  const record = row as unknown as Record<string, unknown>;
  if ('chance_level' in record) {
    return record.chance_level;
  }
  if ('chanceLevel' in record) {
    return record.chanceLevel;
  }
  return undefined;
}

/** Attach the guessing parameter jsCAT 5.x reads. It does not look at `chanceLevel`. */
export function withCatGuessing<T extends { chanceLevel?: number }>(stimuli: T[]): (T & { guessing: number })[] {
  return stimuli.map((stimulus) => ({
    ...stimulus,
    guessing: resolveChanceLevel(stimulus.chanceLevel),
  }));
}

const transformCSV = (csvInput: ParsedRowType[], sequentialStimulus: boolean): TransformedCorpus => {
  let currTrialTypeBlock = '';

  const blockThresholds: number[] = [];

  let stimulusData: StimulusType[] = [];
  let downexData: StimulusType[] = [];
  let totalTrials = 0;
  let totalDownexTrials = 0;

  csvInput.forEach((row) => {
    // Leaving this here for quick testing of a certain type of trial
    //if (row.block_index !== '5') return;

    if (row.block_threshold && !blockThresholds.includes(row.block_threshold)) {
      blockThresholds.push(row.block_threshold);
    }

    const newRow: StimulusType = {
      source: row.source,
      block_index: parseInt(row.block_index, 10),
      task: row.task,
      // for testing, will be removed
      prompt: row.prompt,
      item: writeItem(row),
      origItemNum: row.orig_item_num,
      trialType: row.trial_type,
      image: row?.image?.includes(',') ? (row.image as string).replace(' ', '').split(',') : row?.image,
      timeLimit: row.time_limit,
      answer: _toNumber(row.answer) || row.answer,
      assessmentStage: row.assessment_stage,
      chanceLevel: resolveChanceLevel(rawChanceLevel(row)),
      itemId: row.item_id,
      itemUid: row.item_uid,
      distractors: (() => {
        if (row.task === 'child-survey') {
          return getChildSurveyResponses();
        }
        return containsLettersOrSlash(row.response_alternatives) ||
          (row.task === 'adult-reasoning' && row.response_alternatives.includes(';'))
          ? row.response_alternatives.split(',')
          : stringToNumberArray(row.response_alternatives);
      })(),
      audioFile: row.audio_file?.includes(',')
        ? (row.audio_file as string).split(',').map((file) => file.trim())
        : (row.audio_file as string)?.trim(),
      // difficulty must be undefined to avoid running cat
      difficulty: taskStore().runCat ? parseFloat(row.d || row.difficulty) : NaN,
      randomize: row.randomize as 'yes' | 'no' | 'at_block_level',
      trialNumber: row.trial_num,
      downex: row.downex?.toUpperCase() === 'TRUE' || row.downex?.toUpperCase() === 'CHECKED',
      storyGroup: _toNumber(row.story_group),
      discrimination: resolveDiscrimination(row.discrimination),
      responseBranches: writeResponseBranches(row),
      storyBranch: row.story_branch,
      animationTypes: parseCommaSeparated(row.animation_types),
      animationTargets: parseCommaSeparated(row.animation_targets),
      ...parseAnimationTriggers(row.animation_triggers),
      feedbackItemIds: row.feedback_item_ids?.trim()
        ? row.feedback_item_ids.split(',').map((id) => id.trim())
        : undefined,
      device: row.device?.trim().toLowerCase() || undefined,
    };

    if (row.task === 'same-different-selection') {
      newRow.requiredSelections = _toNumber(row.required_selections);
    }

    if (row.task === 'Mental Rotation') {
      newRow.item = camelize(newRow.item as string);
      newRow.answer = camelize(newRow.answer as string);
      newRow.distractors = (newRow.distractors as string[]).map((choice) => camelize(choice));
    }

    if (row.task === 'same-different-selection') {
      newRow.requiredSelections = parseInt(row.required_selections, 10);
    }

    const currentTrialType = newRow.trialType;
    if (currentTrialType !== currTrialTypeBlock) {
      currTrialTypeBlock = currentTrialType;
    }

    if (newRow.downex) {
      // Add to downex corpus
      downexData.push(newRow);
      totalDownexTrials += 1;
    } else {
      // Add to stimulus corpus
      stimulusData.push(newRow);
      totalTrials += 1;
    }
  });

  taskStore(
    'blockThresholds',
    blockThresholds.sort((a, b) => a - b),
  );

  if (!sequentialStimulus) {
    stimulusData = shuffleStimulusTrials(stimulusData);
    if (downexData.length > 0) {
      downexData = shuffleStimulusTrials(downexData);
    }
  }

  return { stimulusData, downexData, totalTrials, totalDownexTrials };
};

export const getCorpus = async (
  config: Record<string, any>,
  isDev: boolean,
  isAborted: () => boolean = () => false,
) => {
  const { corpus, task, sequentialStimulus } = config;

  const bucketName = getBucketName(task, isDev, 'corpus');

  const corpusUrl = `https://storage.googleapis.com/${bucketName}/${corpus}.csv?alt=media`;

  const csvTransformed: TransformedCorpus = {
    stimulusData: [],
    downexData: [],
    totalTrials: 0,
    totalDownexTrials: 0,
  };

  function downloadCSV(url: string) {
    return new Promise((resolve, reject) => {
      Papa.parse<ParsedRowType>(url, {
        download: true,
        header: true,
        skipEmptyLines: true,
        complete: (results) => {
          // transformCSV writes taskStore (blockThresholds), so skip it for an aborted launch
          if (isAborted()) return resolve(results.data);
          const parsed = transformCSV(results.data, sequentialStimulus);
          csvTransformed.stimulusData.push(...parsed.stimulusData);
          csvTransformed.downexData.push(...parsed.downexData);
          csvTransformed.totalTrials += parsed.totalTrials;
          csvTransformed.totalDownexTrials += parsed.totalDownexTrials;
          resolve(results.data);
        },
        error: (error) => {
          reject(error);
        },
      });
    });
  }

  async function parseCSVs(urls: string[]) {
    const promises = urls.map((url, _i) => downloadCSV(url));
    return Promise.all(promises);
  }

  async function fetchData() {
    const urls = [corpusUrl];
    try {
      await parseCSVs(urls);
    } catch (error) {
      Logger.getInstance().error(error, { source: 'getCorpus' });
    }
    if (isAborted()) return;
    taskStore('totalTrials', csvTransformed.totalTrials);
    taskStore('totalDownexTrials', csvTransformed.totalDownexTrials);
  }

  await fetchData();
  if (isAborted()) return;

  taskStore('corpora', {
    stimulus: csvTransformed.stimulusData, // previously shuffled by shuffleStimulusTrials
    downex: csvTransformed.downexData,
  });
};

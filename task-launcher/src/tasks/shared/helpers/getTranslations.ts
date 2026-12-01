import { taskStore } from '../../../taskStore';
import { Logger } from '../../../utils/logger';
import { camelize } from './camelize';
import { retryTransient } from './retryTransient';

import 'regenerator-runtime/runtime';

const translations: Record<string, string> = {};

function parseTranslations(translationData: Record<string, string>[]) {
  for (const [key, value] of Object.entries(translationData)) {
    translations[camelize(key.trim())] = value as unknown as string;
  }
}

export const getTranslations = async (
  isDev: boolean,
  taskName: string,
  configLanguage?: string,
  isAborted: () => boolean = () => false,
) => {
  // adult reasoning strings are in the math item bank
  if (taskName === 'adult-reasoning') {
    taskName = 'egma-math';
  }

  async function downloadJson(url: string): Promise<Record<string, string>[]> {
    return retryTransient(async () => {
      const response = await fetch(url);
      if (!response.ok) {
        throw Object.assign(new Error(`Failed to fetch translations (${response.status}): ${url}`), {
          status: response.status,
        });
      }
      return readTranslationJson(response);
    });
  }

  async function readTranslationJson(response: Response): Promise<Record<string, string>[]> {
    const data: unknown = await response.json();
    const rows = data as Record<string, string>[];

    if (!isAborted()) parseTranslations(rows);
    return rows;
  }

  async function loadTranslationJsons(urls: string[]) {
    return Promise.all(urls.map((url) => downloadJson(url)));
  }

  async function fetchData() {
    const urls = [
      `https://storage.googleapis.com/levante-assets-${
        isDev ? 'dev' : 'prod'
      }/translations/itembank/${taskName}/${configLanguage}/item-bank-translations.json`,
      `https://storage.googleapis.com/levante-assets-${
        isDev ? 'dev' : 'prod'
      }/translations/itembank/general/${configLanguage}/item-bank-translations.json`,
    ];

    // hostile attribution requires some strings in the theory of mind item bank
    if (taskName === 'hostile-attribution') {
      urls.push(
        `https://storage.googleapis.com/levante-assets-${
          isDev ? 'dev' : 'prod'
        }/translations/itembank/theory-of-mind/${configLanguage}/item-bank-translations.json`,
      );
    }
    try {
      await loadTranslationJsons(taskName === 'intro' ? [urls[1]] : urls);
      if (isAborted()) return;
      taskStore('translations', translations);
    } catch (error) {
      Logger.getInstance().error(error, { source: 'getTranslations', taskName });
      throw error;
    }
  }

  await fetchData();
};

import type { RoarAppkit } from '@levante-framework/firekit';
import { taskStore } from '../../../taskStore';
import {
  getDefaultPopulationKonturH3ApiUrl,
  getDefaultPopulationWorldpopH3ApiUrl,
  getKonturH3ShardBaseUrl,
} from './cloudFunctions';

type PopulationSource = 'kontur' | 'worldpop';

type PopulationLookupResult = {
  population: number | null;
  source: PopulationSource | 'unknown';
};

type KonturShard = {
  resolutions?: Record<string, Record<string, number>>;
};

const POPULATION_LOOKUP_TIMEOUT_MS = 25000;

const shardCache = new Map<string, KonturShard>();

let firekit: RoarAppkit | null = null;
export function initPopulationApi(config: Record<string, any>): void {
  firekit = config.firekit ?? null;
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  if (taskStore().demoMode || !firekit) return {};

  const user = firekit.firebaseProject?.auth?.currentUser;
  if (!user) return {};

  const token = await user.getIdToken();
  return { Authorization: `Bearer ${token}` };
}

function parsePopulation(payload: any): number | null {
  const candidates = [
    payload?.data?.total_population,
    payload?.population,
    payload?.pop,
    payload?.estimatedPopulation,
    payload?.data?.population,
    payload?.result?.population,
  ];
  for (let i = 0; i < candidates.length; i += 1) {
    const n = Number(candidates[i]);
    if (Number.isFinite(n) && n >= 0) return n;
  }
  return null;
}

async function readGzipJson(url: string): Promise<unknown> {
  const response = await fetch(url, { cache: 'force-cache' });
  if (!response.ok) {
    throw new Error(`Kontur shard request failed (${response.status})`);
  }
  const compressed = await response.arrayBuffer();
  const Decoder = (
    globalThis as unknown as {
      DecompressionStream?: new (format: string) => ReadableWritablePair;
    }
  ).DecompressionStream;
  if (!Decoder) {
    throw new Error('This browser cannot read the Kontur shard');
  }
  const decoded = new Response(new Blob([compressed]).stream().pipeThrough(new Decoder('gzip')));
  return decoded.json();
}

function parseKonturShard(json: unknown): KonturShard | null {
  const resolutions = (json as { resolutions?: unknown } | null)?.resolutions;
  if (!resolutions || typeof resolutions !== 'object') return null;
  return { resolutions: resolutions as Record<string, Record<string, number>> };
}

/** Resolution-5 parent shard. Resolutions 6 and 7 are read from this file and never requested. */
export async function loadKonturShard(res5CellId: string): Promise<KonturShard | null> {
  const cached = shardCache.get(res5CellId);
  if (cached) return cached;

  try {
    const json = await readGzipJson(`${getKonturH3ShardBaseUrl()}/${res5CellId}.json.gz`);
    const shard = parseKonturShard(json);
    if (shard) shardCache.set(res5CellId, shard);
    return shard;
  } catch {
    return null;
  }
}

/** A missing count is below the threshold. It is not sent to WorldPop. */
export function konturPopulationFromShard(
  shard: KonturShard | null,
  cellId: string,
  resolution: number,
): PopulationLookupResult {
  const value = Number(shard?.resolutions?.[String(resolution)]?.[cellId]);
  if (!Number.isFinite(value) || value < 0) {
    return { population: null, source: 'unknown' };
  }
  return { population: Math.round(value), source: 'kontur' };
}

async function fetchPopulation(
  endpoint: string,
  source: PopulationSource,
  cellId: string,
  resolution: number,
): Promise<PopulationLookupResult> {
  if (!endpoint) return { population: null, source: 'unknown' };

  try {
    const headers = await getAuthHeaders();

    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), POPULATION_LOOKUP_TIMEOUT_MS);
    const response = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        ...headers,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ cellId, resolution }),
    });
    window.clearTimeout(timeout);

    if (!response.ok) {
      return { population: null, source };
    }

    const payload = await response.json().catch(() => ({}));
    const resolvedSourceRaw = String(payload?.source || '')
      .trim()
      .toLowerCase();
    const resolvedSource: PopulationSource | 'unknown' =
      resolvedSourceRaw === 'kontur' || resolvedSourceRaw === 'worldpop' ? resolvedSourceRaw : source;
    const parsed = parsePopulation(payload);
    if (typeof parsed === 'number') {
      return { population: parsed, source: resolvedSource };
    }
    return { population: null, source: resolvedSource };
  } catch {
    return { population: null, source };
  }
}

export async function lookupPopulationForCell(cellId: string, resolution: number): Promise<PopulationLookupResult> {
  const konturUrl = getDefaultPopulationKonturH3ApiUrl();
  const worldpopUrl = getDefaultPopulationWorldpopH3ApiUrl();
  const orderedSources: PopulationSource[] = ['kontur', 'worldpop'];

  let attemptedKnownSource: PopulationSource | 'unknown' = 'unknown';
  for (let i = 0; i < orderedSources.length; i += 1) {
    const source = orderedSources[i];
    const endpoint = source === 'kontur' ? konturUrl : worldpopUrl;
    const result = await fetchPopulation(endpoint, source, cellId, resolution);
    if (result.source !== 'unknown') attemptedKnownSource = result.source;
    if (typeof result.population === 'number') return result;
  }

  return { population: null, source: attemptedKnownSource };
}

import { Logger } from '../../../utils/logger';

export interface MediaResourceEntry {
  name: string;
  startTime: number;
  responseEnd: number;
  duration: number;
}

export interface MediaReadySummary {
  audioCount: number;
  imageCount: number;
  videoCount: number;
  unknownCount: number;
  downloadSpanMs: number;
  slowestMs: number;
}

let launchedAtMs: number | null = null;
let reported = false;
let launchedTaskName = '';
let launchedLanguage = '';
let observer: PerformanceObserver | undefined;
let observedEntries: MediaResourceEntry[] = [];

function isAssetUrl(name: string) {
  try {
    const url = new URL(name);
    return url.hostname === 'storage.googleapis.com' && !url.pathname.includes('/storage/v1/');
  } catch {
    return false;
  }
}

function mediaKind(name: string) {
  const path = name.split('?')[0].toLowerCase();
  if (/\.(mp3|wav|ogg|m4a)$/.test(path)) return 'audio';
  if (/\.(png|webp|jpe?g|gif|svg)$/.test(path)) return 'image';
  if (/\.(mp4|webm|ogv)$/.test(path)) return 'video';
  if (isAssetUrl(name)) return 'unknown';
  return null;
}

export function summarizeMediaResources(entries: MediaResourceEntry[], sinceMs: number): MediaReadySummary {
  const media = entries.filter((entry) => entry.startTime >= sinceMs && mediaKind(entry.name));
  const summary: MediaReadySummary = {
    audioCount: 0,
    imageCount: 0,
    videoCount: 0,
    unknownCount: 0,
    downloadSpanMs: 0,
    slowestMs: 0,
  };
  if (media.length === 0) return summary;

  let earliest = Number.POSITIVE_INFINITY;
  let latest = 0;
  for (const entry of media) {
    const kind = mediaKind(entry.name);
    if (kind === 'audio') summary.audioCount += 1;
    if (kind === 'image') summary.imageCount += 1;
    if (kind === 'video') summary.videoCount += 1;
    if (kind === 'unknown') summary.unknownCount += 1;
    const end = entry.responseEnd > entry.startTime ? entry.responseEnd : entry.startTime + entry.duration;
    if (entry.startTime < earliest) earliest = entry.startTime;
    if (end > latest) latest = end;
    if (entry.duration > summary.slowestMs) summary.slowestMs = entry.duration;
  }
  summary.downloadSpanMs = Math.max(0, Math.round(latest - earliest));
  summary.slowestMs = Math.round(summary.slowestMs);
  return summary;
}

export function stopMediaObservation() {
  observer?.disconnect();
  observer = undefined;
  observedEntries = [];
}

function readResourceEntries(): MediaResourceEntry[] {
  if (!observer) return (performance.getEntriesByType?.('resource') ?? []) as PerformanceResourceTiming[];
  return observedEntries.concat(observer.takeRecords() as PerformanceResourceTiming[]);
}

export function markTaskLaunched(taskName: string, language: string, nowMs = performance.now()) {
  stopMediaObservation();
  launchedAtMs = nowMs;
  reported = false;
  launchedTaskName = taskName;
  launchedLanguage = language;
  if (!globalThis.PerformanceObserver?.supportedEntryTypes?.includes('resource')) return;
  try {
    const entries = observedEntries;
    observer = new PerformanceObserver((list) => {
      entries.push(...(list.getEntries() as PerformanceResourceTiming[]));
    });
    observer.observe({ entryTypes: ['resource'] });
  } catch {
    stopMediaObservation();
  }
}

export function reportTaskMediaReady(nowMs = performance.now(), entries?: MediaResourceEntry[]) {
  if (reported || launchedAtMs == null) return;
  reported = true;
  const readyMs = Math.max(0, Math.round(nowMs - launchedAtMs));
  try {
    const summary = summarizeMediaResources(entries ?? readResourceEntries(), launchedAtMs);
    Logger.getInstance().capture('Task media ready', {
      taskName: launchedTaskName,
      language: launchedLanguage,
      readyMs,
      ...summary,
    });
  } catch {
    return;
  } finally {
    stopMediaObservation();
  }
}

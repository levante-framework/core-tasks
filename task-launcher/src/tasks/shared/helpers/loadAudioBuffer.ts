import { jsPsych } from '../../taskSetup';

const pendingLoads = new Map<string, Promise<AudioBuffer | null>>();

/**
 * Gets a decoded clip, loading it if it was not preloaded.
 *
 * jsPsych resolves to its "tmp" placeholder when a clip is requested again while
 * it is still loading, so overlapping requests have to share the first load.
 */
export function loadAudioBuffer(audioUri: string): Promise<AudioBuffer | null> {
  const pending = pendingLoads.get(audioUri);
  if (pending) return pending;

  const load = (jsPsych.pluginAPI.getAudioBuffer(audioUri) as Promise<AudioBuffer | null>).finally(() => {
    pendingLoads.delete(audioUri);
  });
  pendingLoads.set(audioUri, load);
  return load;
}

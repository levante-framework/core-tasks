import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PageAudioHandler } from './audioHandler';
import { disableStagger, handleStaggeredButtons } from './staggerButtons';

const storeState: Record<string, unknown> = {};
const sources: Array<{
  buffer: AudioBuffer | null;
  onended: (() => void) | null;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
  connect: ReturnType<typeof vi.fn>;
}> = [];

const audioContext = {
  currentTime: 10,
  destination: {},
  createBufferSource: () => {
    const source = {
      buffer: null as AudioBuffer | null,
      onended: null as (() => void) | null,
      start: vi.fn(),
      stop: vi.fn(),
      disconnect: vi.fn(),
      connect: vi.fn(),
    };
    sources.push(source);
    return source;
  },
};

const buffers: Record<string, AudioBuffer> = {
  'uri-angry': { duration: 1 } as AudioBuffer,
  'uri-calm': { duration: 1.5 } as AudioBuffer,
  'uri-scared': { duration: 0.8 } as AudioBuffer,
};

vi.mock('../../..', () => ({
  mediaAssets: {
    audio: {
      angry: 'uri-angry',
      calm: 'uri-calm',
      scared: 'uri-scared',
      nullAudio: 'uri-null',
    },
  },
}));

vi.mock('../../taskSetup', () => ({
  jsPsych: {
    pluginAPI: {
      audioContext: () => audioContext,
      getAudioBuffer: async (uri: string) => buffers[uri] ?? null,
    },
  },
}));

vi.mock('../../../taskStore', () => {
  function taskStore(...args: unknown[]) {
    const key = args[0];
    if (typeof key !== 'string') return storeState;
    if (args.length < 2) return storeState[key];
    storeState[key] = args[1];
    return args[1];
  }
  return { taskStore };
});

vi.mock('../../../utils/logger', () => ({
  Logger: { getInstance: () => ({ error: vi.fn() }) },
}));

function makeButton() {
  const classes = new Set<string>();
  return {
    classList: {
      add: (...names: string[]) => {
        for (const name of names) classes.add(name);
      },
      remove: (...names: string[]) => {
        for (const name of names) classes.delete(name);
      },
      contains: (name: string) => classes.has(name),
    },
    style: { animation: '' },
    offsetHeight: 1,
  } as unknown as HTMLButtonElement;
}

function pageState() {
  return {
    getStimulusDurationMs: async () => 2000,
    disableReplayBtn: vi.fn(),
    enableReplayBtn: vi.fn(),
  };
}

async function flushMicrotasks() {
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

describe('staggered choice audio', () => {
  beforeEach(() => {
    sources.length = 0;
    vi.useFakeTimers();
    disableStagger();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('schedules every choice up front, back to back, after the prompt', async () => {
    const buttons = [makeButton(), makeButton(), makeButton()];
    const done = handleStaggeredButtons(pageState() as never, buttons, ['angry', 'calm', 'scared']);
    await flushMicrotasks();
    expect(sources).toHaveLength(3);

    const starts = sources.map((source) => source.start.mock.calls[0][0] as number);
    expect(starts[0]).toBeCloseTo(12.3, 5);
    expect(starts[1] - starts[0]).toBeCloseTo(1, 5);
    expect(starts[2] - starts[1]).toBeCloseTo(1.5, 5);
    expect(buttons[0].classList.contains('lev-staggered-grayscale')).toBe(true);

    await vi.advanceTimersByTimeAsync(2300);
    expect(buttons[0].classList.contains('lev-staggered-grayscale')).toBe(false);
    expect(buttons[1].classList.contains('lev-staggered-grayscale')).toBe(true);

    sources[2].onended?.();
    await done;
    expect(buttons[0].classList.contains('lev-staggered-disabled')).toBe(false);
  });

  it('stops clips that have not played yet when playback is cancelled', async () => {
    const buttons = [makeButton(), makeButton(), makeButton()];
    const state = pageState();
    const done = handleStaggeredButtons(state as never, buttons, ['angry', 'calm', 'scared']);
    await flushMicrotasks();
    expect(sources).toHaveLength(3);

    PageAudioHandler.stopAndDisconnectNode();
    for (const source of sources) {
      expect(source.stop).toHaveBeenCalled();
      expect(source.disconnect).toHaveBeenCalled();
      expect(source.onended).toBeNull();
    }

    await vi.advanceTimersByTimeAsync(10000);
    expect(state.enableReplayBtn).not.toHaveBeenCalled();
    void done;
  });
});

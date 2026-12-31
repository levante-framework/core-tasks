import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Logger } from '../../../utils/logger';
import { activateFullscreen } from './activateFullscreen';

const requestFullscreen = vi.fn((..._args: unknown[]) => Promise.resolve());

vi.mock('fscreen', () => ({
  default: {
    fullscreenEnabled: true,
    requestFullscreenFunction: () => requestFullscreen,
    requestFullscreen: (...args: unknown[]) => requestFullscreen(...args),
  },
}));

function setNavigator({ webdriver, userAgent }: { webdriver: boolean; userAgent: string }) {
  vi.stubGlobal('navigator', { webdriver, userAgent });
}

describe('activateFullscreen', () => {
  beforeEach(() => {
    requestFullscreen.mockClear();
    Logger.resetInstance();
    Logger.setInstance(
      { capture: vi.fn(), error: vi.fn() },
      { taskName: 'same-different-selection' } as GameParamsType,
      {} as UserParamsType,
    );
    setNavigator({
      webdriver: false,
      userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/159.0.0.0 Safari/537.36',
    });
    vi.stubGlobal('document', { documentElement: {} });
  });

  afterEach(() => {
    Logger.resetInstance();
    vi.unstubAllGlobals();
  });

  it('does not request fullscreen in HeadlessChrome', () => {
    setNavigator({
      webdriver: true,
      userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 HeadlessChrome/159.0.0.0 Safari/537.36',
    });

    activateFullscreen('enterFullscreen');

    expect(requestFullscreen).not.toHaveBeenCalled();
  });

  it('requests fullscreen from a normal browser', () => {
    activateFullscreen('enterFullscreen');

    expect(requestFullscreen).toHaveBeenCalledOnce();
  });
});

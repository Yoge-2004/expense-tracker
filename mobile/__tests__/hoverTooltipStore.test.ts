/**
 * @file hoverTooltipStore.test.ts
 * @description Unit tests for the global hover tooltip pub-sub store.
 */

import {
  getActiveHoverTooltip,
  hideHoverTooltip,
  showHoverTooltip,
  subscribeHoverTooltip,
} from '../services/ui/hoverTooltipStore';

const SAMPLE_RECT = { x: 40, y: 120, width: 36, height: 36 };

describe('hoverTooltipStore', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    hideHoverTooltip();
  });

  afterEach(() => {
    hideHoverTooltip();
    jest.useRealTimers();
  });

  it('shows a tooltip after the configured hover delay and notifies subscribers', () => {
    const spy = jest.fn();
    const unsub = subscribeHoverTooltip(spy);

    showHoverTooltip(
      { ownerId: 'btn-1', label: 'Add loan', placement: 'top', anchorRect: SAMPLE_RECT },
      { delayMs: 200 }
    );
    expect(getActiveHoverTooltip()).toBeNull();

    jest.advanceTimersByTime(200);
    expect(getActiveHoverTooltip()?.label).toBe('Add loan');
    expect(spy).toHaveBeenCalledTimes(1);
    unsub();
  });

  it('shows immediately and auto-hides when autoHideMs is provided', () => {
    showHoverTooltip(
      { ownerId: 'btn-2', label: 'Close', shortcut: 'Esc', placement: 'bottom', anchorRect: SAMPLE_RECT },
      { delayMs: 0, autoHideMs: 1500 }
    );
    expect(getActiveHoverTooltip()?.shortcut).toBe('Esc');

    jest.advanceTimersByTime(1500);
    expect(getActiveHoverTooltip()).toBeNull();
  });

  it('ignores hide calls from a non-owning element', () => {
    showHoverTooltip(
      { ownerId: 'btn-a', label: 'Stealth mode', placement: 'top', anchorRect: SAMPLE_RECT },
      { delayMs: 0 }
    );
    hideHoverTooltip('btn-b');
    expect(getActiveHoverTooltip()?.ownerId).toBe('btn-a');

    hideHoverTooltip('btn-a');
    expect(getActiveHoverTooltip()).toBeNull();
  });

  it('ignores blank labels', () => {
    showHoverTooltip(
      { ownerId: 'btn-blank', label: '   ', placement: 'top', anchorRect: SAMPLE_RECT },
      { delayMs: 0 }
    );
    expect(getActiveHoverTooltip()).toBeNull();
  });
});

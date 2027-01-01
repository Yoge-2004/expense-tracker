/**
 * @file hoverTooltipStore.ts
 * @description Lightweight pub-sub store driving the global theme-aware hover tooltip overlay.
 * Decouples tooltip triggers (PressScale, AppButton, AppTooltip) from the root/modal portal.
 */

import type { AnchorRect, TooltipPlacement } from '../../components/ui/appTooltipLayout';
import { HOVER_DELAY_MS } from '../../components/ui/appTooltipLayout';

export interface ActiveHoverTooltip {
  ownerId: string;
  label: string;
  shortcut?: string;
  placement: TooltipPlacement;
  anchorRect: AnchorRect;
}

type Listener = (state: ActiveHoverTooltip | null) => void;

let activeTooltip: ActiveHoverTooltip | null = null;
let showTimer: ReturnType<typeof setTimeout> | null = null;
let hideTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<Listener>();

function emit(): void {
  listeners.forEach((listener) => listener(activeTooltip));
}

function clearPendingTimers(): void {
  if (showTimer) {
    clearTimeout(showTimer);
    showTimer = null;
  }
  if (hideTimer) {
    clearTimeout(hideTimer);
    hideTimer = null;
  }
}

export function getActiveHoverTooltip(): ActiveHoverTooltip | null {
  return activeTooltip;
}

export function subscribeHoverTooltip(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function showHoverTooltip(
  payload: ActiveHoverTooltip,
  options?: { delayMs?: number; autoHideMs?: number }
): void {
  const trimmed = payload.label.trim();
  if (!trimmed) return;
  clearPendingTimers();

  const normalized: ActiveHoverTooltip = { ...payload, label: trimmed };
  const delayMs = options?.delayMs ?? HOVER_DELAY_MS;
  const autoHideMs = options?.autoHideMs ?? 3500;

  const commit = () => {
    activeTooltip = normalized;
    emit();
    if (autoHideMs && autoHideMs > 0) {
      hideTimer = setTimeout(() => {
        if (activeTooltip?.ownerId === normalized.ownerId) {
          activeTooltip = null;
          emit();
        }
      }, autoHideMs);
    }
  };

  if (delayMs <= 0) {
    commit();
  } else {
    showTimer = setTimeout(commit, delayMs);
  }
}

export function hideHoverTooltip(ownerId?: string): void {
  if (ownerId && activeTooltip && activeTooltip.ownerId !== ownerId) {
    clearPendingTimers();
    return;
  }
  clearPendingTimers();
  if (activeTooltip !== null) {
    activeTooltip = null;
    emit();
  }
}

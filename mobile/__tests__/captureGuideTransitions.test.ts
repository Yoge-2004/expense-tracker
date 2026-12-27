/**
 * @file captureGuideTransitions.test.ts
 * @description Unit tests for pure capture-guide wizard step and return-banner transitions.
 */

import {
  INITIAL_CAPTURE_STATUS,
  resolveInitialCaptureStep,
  resolveReturnCaptureTransition,
} from '../hooks/capture/captureGuideTransitions';
import type { BackgroundSyncStatus } from '../services/notifications/capture/notificationCapture';

const makeStatus = (overrides: Partial<BackgroundSyncStatus> = {}): BackgroundSyncStatus => ({
  ...INITIAL_CAPTURE_STATUS,
  ...overrides,
});

describe('resolveInitialCaptureStep', () => {
  it('jumps to step 4 when access and SMS permission are both granted', () => {
    const res = resolveInitialCaptureStep(
      makeStatus({ accessGranted: true, hasSmsPermission: true }),
      true,
      true
    );
    expect(res).toEqual({ nextStep: 4, banner: null });
  });

  it('stays on step 1 for Expo Go runtime', () => {
    const res = resolveInitialCaptureStep(makeStatus({ runtime: 'expo-go' }), false, false);
    expect(res).toEqual({ nextStep: 1, banner: null });
  });

  it('opens step 3 with success banner when only notification access is granted', () => {
    const res = resolveInitialCaptureStep(
      makeStatus({ accessGranted: true, hasSmsPermission: false }),
      true,
      false
    );
    expect(res.nextStep).toBe(3);
    expect(res.banner?.tone).toBe('success');
  });

  it('opens step 2 with info banner when returning from restricted settings', () => {
    const res = resolveInitialCaptureStep(makeStatus(), true, true);
    expect(res.nextStep).toBe(2);
    expect(res.banner?.tone).toBe('info');
  });

  it('chooses step 1 when restricted settings are possible, otherwise step 3', () => {
    expect(resolveInitialCaptureStep(makeStatus(), true, false)).toEqual({
      nextStep: 1,
      banner: null,
    });
    expect(resolveInitialCaptureStep(makeStatus(), false, false)).toEqual({
      nextStep: 3,
      banner: null,
    });
  });
});

describe('resolveReturnCaptureTransition', () => {
  it('returns empty object when required permissions are done and action is none', () => {
    const res = resolveReturnCaptureTransition(
      'none',
      makeStatus({ accessGranted: true, hasSmsPermission: true })
    );
    expect(res).toEqual({});
  });

  it('reports battery optimization warning or verified banner when required perms are done', () => {
    const offRes = resolveReturnCaptureTransition(
      'battery',
      makeStatus({
        accessGranted: true,
        hasSmsPermission: true,
        ignoringBatteryOptimizations: false,
      })
    );
    expect(offRes.clearPending).toBe(true);
    expect(offRes.banner?.tone).toBe('success');
    expect(offRes.banner?.text).toContain('Doze');

    const okRes = resolveReturnCaptureTransition(
      'notif-post',
      makeStatus({
        accessGranted: true,
        hasSmsPermission: true,
        ignoringBatteryOptimizations: true,
      })
    );
    expect(okRes.clearPending).toBe(true);
    expect(okRes.banner?.text).toContain('Settings verified');
  });

  it('handles try-access for granted (with/without SMS) and denied states', () => {
    const full = resolveReturnCaptureTransition(
      'try-access',
      makeStatus({ accessGranted: true, hasSmsPermission: true })
    );
    expect(full.nextStep).toBe(4);
    expect(full.haptic).toBe('success');
    expect(full.clearPending).toBe(true);

    const partial = resolveReturnCaptureTransition(
      'try-access',
      makeStatus({ accessGranted: true, hasSmsPermission: false })
    );
    expect(partial.nextStep).toBe(3);

    const denied = resolveReturnCaptureTransition(
      'try-access',
      makeStatus({ accessGranted: false })
    );
    expect(denied.nextStep).toBe(2);
    expect(denied.haptic).toBe('light');
    expect(denied.banner?.tone).toBe('info');
  });

  it('handles app-info return transition', () => {
    const res = resolveReturnCaptureTransition('app-info', makeStatus());
    expect(res.clearPending).toBe(true);
    expect(res.nextStep).toBe(3);
    expect(res.banner?.tone).toBe('info');
  });

  it('handles enable-access for granted (with/without SMS) and denied states', () => {
    const full = resolveReturnCaptureTransition(
      'enable-access',
      makeStatus({ accessGranted: true, hasSmsPermission: true })
    );
    expect(full.nextStep).toBe(4);
    expect(full.banner?.text).toContain('Required permissions are verified');

    const partial = resolveReturnCaptureTransition(
      'enable-access',
      makeStatus({ accessGranted: true, hasSmsPermission: false })
    );
    expect(partial.nextStep).toBe(3);
    expect(partial.banner?.text).toContain('Bank SMS');

    const denied = resolveReturnCaptureTransition(
      'enable-access',
      makeStatus({ accessGranted: false })
    );
    expect(denied.haptic).toBe('warning');
    expect(denied.banner?.tone).toBe('warning');
  });

  it('handles battery and notif-post actions when required perms are incomplete', () => {
    expect(
      resolveReturnCaptureTransition(
        'battery',
        makeStatus({ ignoringBatteryOptimizations: true })
      ).banner?.tone
    ).toBe('success');
    expect(
      resolveReturnCaptureTransition(
        'battery',
        makeStatus({ ignoringBatteryOptimizations: false })
      ).banner?.tone
    ).toBe('warning');

    expect(
      resolveReturnCaptureTransition('notif-post', makeStatus({ canPostNotifications: true }))
        .banner?.tone
    ).toBe('success');
    expect(
      resolveReturnCaptureTransition('notif-post', makeStatus({ canPostNotifications: false }))
        .banner?.tone
    ).toBe('warning');
  });

  it('clears pending action for default none when required perms are incomplete', () => {
    expect(resolveReturnCaptureTransition('none', makeStatus())).toEqual({
      clearPending: true,
    });
  });
});

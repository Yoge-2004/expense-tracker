/**
 * @file AppTourContext.tsx
 * @description Root-level context driving the interactive, live-navigation app tour across tabs.
 */

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { DeviceEventEmitter } from 'react-native';
import { useRouter, useSegments, type Href } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useAuth } from '../auth/AuthContext';
import { APP_TOUR_STEPS, type AppTourStep, type TourDashboardSegment } from '../../components/onboarding/appTourSteps';
import { hasSeenAppTour, markAppTourSeen } from '../../services/onboarding/appTourStorage';

export const TOUR_SEGMENT_EVENT = 'expenseTracker:tourDashboardSegment';

export interface AppTourContextValue {
  isActive: boolean;
  minimized: boolean;
  stepIndex: number;
  currentStep: AppTourStep;
  totalSteps: number;
  triedStepIds: Record<string, boolean>;
  startTour: () => void;
  nextStep: () => void;
  prevStep: () => void;
  goToStep: (index: number) => void;
  skipTour: () => void;
  finishTour: () => void;
  toggleMinimized: () => void;
  runCurrentTryAction: () => void;
}

const AppTourContext = createContext<AppTourContextValue | null>(null);

export const AppTourProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { token, userId, isLoading, toggleStealthMode } = useAuth();
  const router = useRouter();
  const segments = useSegments();

  const [isActive, setIsActive] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [triedStepIds, setTriedStepIds] = useState<Record<string, boolean>>({});
  const checkedUserRef = useRef<string | null>(null);

  const navigateForStep = useCallback(
    (step: AppTourStep) => {
      try {
        router.navigate(step.route as Href);
      } catch {
        // Non-fatal in test/detached navigation contexts.
      }
      if (step.dashboardSegment) {
        const segment: TourDashboardSegment = step.dashboardSegment;
        setTimeout(() => {
          DeviceEventEmitter.emit(TOUR_SEGMENT_EVENT, { segment });
        }, 60);
      }
    },
    [router]
  );

  useEffect(() => {
    if (isLoading || !token || !userId) return;
    if (segments[0] !== '(tabs)') return;
    const normalizedId = String(userId).trim();
    if (!normalizedId || checkedUserRef.current === normalizedId) return;

    let cancelled = false;
    checkedUserRef.current = normalizedId;

    hasSeenAppTour(normalizedId).then((seen) => {
      if (!cancelled && !seen) {
        setStepIndex(0);
        setMinimized(false);
        setTriedStepIds({});
        setIsActive(true);
        navigateForStep(APP_TOUR_STEPS[0]);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [isLoading, token, userId, segments, navigateForStep]);

  const goToStep = useCallback(
    (next: number) => {
      const clamped = Math.max(0, Math.min(APP_TOUR_STEPS.length - 1, next));
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      setStepIndex(clamped);
      setMinimized(false);
      navigateForStep(APP_TOUR_STEPS[clamped]);
    },
    [navigateForStep]
  );

  const startTour = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setStepIndex(0);
    setMinimized(false);
    setTriedStepIds({});
    setIsActive(true);
    navigateForStep(APP_TOUR_STEPS[0]);
  }, [navigateForStep]);

  const completeAndDismiss = useCallback(
    (returnHome: boolean) => {
      setIsActive(false);
      setMinimized(false);
      void markAppTourSeen(userId);
      if (returnHome) {
        navigateForStep(APP_TOUR_STEPS[0]);
      }
    },
    [userId, navigateForStep]
  );

  const skipTour = useCallback(() => {
    completeAndDismiss(false);
  }, [completeAndDismiss]);

  const finishTour = useCallback(() => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    completeAndDismiss(true);
  }, [completeAndDismiss]);

  const nextStep = useCallback(() => {
    if (stepIndex >= APP_TOUR_STEPS.length - 1) {
      finishTour();
      return;
    }
    goToStep(stepIndex + 1);
  }, [stepIndex, finishTour, goToStep]);

  const prevStep = useCallback(() => {
    if (stepIndex <= 0) return;
    goToStep(stepIndex - 1);
  }, [stepIndex, goToStep]);

  const toggleMinimized = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setMinimized((prev) => !prev);
  }, []);

  const currentStep = APP_TOUR_STEPS[stepIndex] ?? APP_TOUR_STEPS[0];

  const runCurrentTryAction = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setTriedStepIds((prev) => ({ ...prev, [currentStep.id]: true }));
    if (currentStep.tryActionKind === 'toggle-stealth') {
      toggleStealthMode();
      return;
    }
    navigateForStep(currentStep);
    setMinimized(true);
  }, [currentStep, toggleStealthMode, navigateForStep]);

  const value = useMemo<AppTourContextValue>(
    () => ({
      isActive,
      minimized,
      stepIndex,
      currentStep,
      totalSteps: APP_TOUR_STEPS.length,
      triedStepIds,
      startTour,
      nextStep,
      prevStep,
      goToStep,
      skipTour,
      finishTour,
      toggleMinimized,
      runCurrentTryAction,
    }),
    [
      isActive, minimized, stepIndex, currentStep, triedStepIds,
      startTour, nextStep, prevStep, goToStep, skipTour, finishTour, toggleMinimized, runCurrentTryAction,
    ]
  );

  return <AppTourContext.Provider value={value}>{children}</AppTourContext.Provider>;
};

export function useAppTourContext(): AppTourContextValue | null {
  return useContext(AppTourContext);
}

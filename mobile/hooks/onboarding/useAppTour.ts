/**
 * @file useAppTour.ts
 * @description Manages automatic first-run visibility and manual replay of the guided app tour.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { hasSeenAppTour, markAppTourSeen } from '../../services/onboarding/appTourStorage';

export interface UseAppTourOptions {
  userId: string | number | null | undefined;
  enabled: boolean;
}

export function useAppTour({ userId, enabled }: UseAppTourOptions) {
  const [visible, setVisible] = useState(false);
  const checkedUserRef = useRef<string | null>(null);

  useEffect(() => {
    if (!enabled || userId === null || userId === undefined) return;
    const normalizedId = String(userId).trim();
    if (!normalizedId || checkedUserRef.current === normalizedId) return;

    let cancelled = false;
    checkedUserRef.current = normalizedId;

    hasSeenAppTour(normalizedId).then((seen) => {
      if (!cancelled && !seen) {
        setVisible(true);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [enabled, userId]);

  const openTour = useCallback(() => {
    setVisible(true);
  }, []);

  const closeTour = useCallback(() => {
    setVisible(false);
    void markAppTourSeen(userId);
  }, [userId]);

  return { visible, openTour, closeTour };
}

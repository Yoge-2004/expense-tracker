/**
 * @file InteractiveTourOverlay.tsx
 * @description Non-blocking floating interactive coachmark dock mounted at root layout.
 * Lets users interact directly with the live screen while stepping through features.
 */

import React from 'react';
import { Platform, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../primitives/ThemedText';
import { useAuth } from '../../context/auth/AuthContext';
import { useAppTourContext } from '../../context/onboarding/AppTourContext';
import { Colors, ensureColorContrast } from '../../constants/theme';
import { AppButton } from '../ui';
import { styles } from './interactiveTourStyles';

export const InteractiveTourOverlay: React.FC = () => {
  const tour = useAppTourContext();
  const { theme, themeColors } = useAuth();
  const insets = useSafeAreaInsets();

  if (!tour || !tour.isActive) return null;

  const c = themeColors || Colors[theme];
  const {
    currentStep,
    stepIndex,
    totalSteps,
    minimized,
    triedStepIds,
    nextStep,
    prevStep,
    skipTour,
    toggleMinimized,
    runCurrentTryAction,
  } = tour;

  const isFirst = stepIndex === 0;
  const isLast = stepIndex === totalSteps - 1;
  const hasTried = Boolean(triedStepIds[currentStep.id]);
  const primaryInk = ensureColorContrast(c.primary, c.surface, 4.5);
  const progressPct = ((stepIndex + 1) / totalSteps) * 100;
  const bottomOffset = Math.max(insets.bottom, Platform.OS === 'ios' ? 12 : 10) + 74;

  if (minimized) {
    return (
      <View pointerEvents="box-none" style={[styles.root, { bottom: bottomOffset }]}>
        <TouchableOpacity
          activeOpacity={0.9}
          onPress={toggleMinimized}
          accessibilityRole="button"
          accessibilityLabel="Expand interactive app tour"
          style={[
            styles.minimizedPill,
            { backgroundColor: c.surface, borderColor: c.primary },
          ]}
        >
          <Ionicons name={currentStep.icon} size={16} color={primaryInk} />
          <Text style={[styles.minimizedText, { color: c.text }]}>
            {`Tour · ${stepIndex + 1}/${totalSteps}`}
          </Text>
          <Ionicons name="chevron-up" size={16} color={primaryInk} />
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View pointerEvents="box-none" style={[styles.root, { bottom: bottomOffset }]}>
      <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.primary + '66' }]}>
        <View style={[styles.progressTrack, { backgroundColor: c.inputBg }]}>
          <View style={[styles.progressFill, { width: `${progressPct}%`, backgroundColor: c.primary }]} />
        </View>

        <View style={styles.topRow}>
          <View style={[styles.badgePill, { backgroundColor: c.primary + '1C' }]}>
            <Ionicons name={currentStep.icon} size={14} color={primaryInk} />
            <Text style={[styles.badgeText, { color: primaryInk }]}>
              {`${currentStep.badge} · ${stepIndex + 1}/${totalSteps}`}
            </Text>
          </View>
          <View style={styles.topActions}>
            <TouchableOpacity
              onPress={toggleMinimized}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Minimize tour to explore screen"
              style={styles.iconBtn}
            >
              <Ionicons name="chevron-down" size={18} color={c.textMuted} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={skipTour}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Exit app tour"
            >
              <Text style={[styles.skipText, { color: c.textMuted }]}>Exit</Text>
            </TouchableOpacity>
          </View>
        </View>

        <Text style={[styles.title, { color: c.text }]}>{currentStep.title}</Text>
        <Text style={[styles.desc, { color: c.textMuted }]}>{currentStep.description}</Text>

        <View style={[styles.promptBox, { backgroundColor: c.inputBg, borderColor: c.border }]}>
          <Ionicons
            name={hasTried ? 'checkmark-circle' : 'hand-left-outline'}
            size={16}
            color={hasTried ? c.success : primaryInk}
            style={styles.promptIcon}
          />
          <Text style={[styles.promptText, { color: c.text }]}>{currentStep.actionPrompt}</Text>
        </View>

        <View style={styles.actionsRow}>
          {currentStep.tryActionLabel && currentStep.tryActionKind !== 'none' && (
            <AppButton
              colors={c}
              label={hasTried ? 'Tried it' : currentStep.tryActionLabel}
              icon={hasTried ? 'checkmark-circle-outline' : 'flash-outline'}
              variant="tonal"
              size="sm"
              onPress={runCurrentTryAction}
              style={styles.tryBtn}
            />
          )}
          <View style={styles.navBtns}>
            {!isFirst && (
              <AppButton
                colors={c}
                label="Back"
                variant="ghost"
                size="sm"
                onPress={prevStep}
              />
            )}
            <AppButton
              colors={c}
              label={isLast ? 'Finish' : 'Next'}
              icon={isLast ? 'checkmark' : 'arrow-forward'}
              iconPosition="right"
              variant="primary"
              size="sm"
              onPress={nextStep}
            />
          </View>
        </View>
      </View>
    </View>
  );
};

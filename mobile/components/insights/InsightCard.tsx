/**
 * @file InsightCard.tsx
 * @description Calm editorial metric tile with PressScale feedback, accent-tinted icon chip,
 * muted micro-label, and crisp display/tabular value.
 */

import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../primitives/ThemedText';
import { PressScale } from '../ui';
import { ThemeColors, ensureColorContrast, radius, spacing } from '../../constants/theme';

interface InsightCardProps {
  title: string;
  tag: string;
  icon: keyof typeof Ionicons.glyphMap;
  iconColor: string;
  primaryVal: string;
  primaryValColor?: string;
  subText?: string | React.ReactNode;
  onPress: () => void;
  fullWidth?: boolean;
  colors: ThemeColors;
}

export const InsightCard: React.FC<InsightCardProps> = React.memo(({
  title,
  tag,
  icon,
  iconColor,
  primaryVal,
  primaryValColor,
  subText,
  onPress,
  fullWidth = false,
  colors: c,
}) => {
  const toneInk = ensureColorContrast(iconColor, c.card, 4.5);
  const valInk = primaryValColor ? ensureColorContrast(primaryValColor, c.card, 4.5) : c.text;

  return (
    <PressScale
      haptic="light"
      scaleTo={0.97}
      onPress={onPress}
      style={[
        styles.card,
        fullWidth ? styles.fullCard : styles.halfCard,
        { backgroundColor: c.card },
      ]}
      accessibilityLabel={`${title}: ${primaryVal}`}
    >
      <View style={styles.cardHeader}>
        <View style={[styles.iconChip, { backgroundColor: iconColor + '20' }]}>
          <Ionicons name={icon} size={16} color={toneInk} />
        </View>
        <View style={styles.headerRight}>
          <Text style={[styles.cardTag, { color: c.textMuted }]} numberOfLines={1}>
            {tag}
          </Text>
          {fullWidth && <Ionicons name="chevron-forward" size={15} color={c.textMuted} />}
        </View>
      </View>

      <Text style={[styles.cardTitle, { color: c.textMuted }]} numberOfLines={1}>
        {title}
      </Text>

      <Text
        display
        numeric
        style={[styles.cardPrimaryVal, { color: valInk }]}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {primaryVal}
      </Text>

      {typeof subText === 'string' ? (
        <Text style={[styles.cardSubText, { color: c.textMuted }]} numberOfLines={1}>
          {subText}
        </Text>
      ) : (
        subText
      )}
    </PressScale>
  );
});

InsightCard.displayName = 'InsightCard';

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.lg,
    padding: spacing.lg,
  },
  halfCard: {
    flexBasis: '46%',
    flexGrow: 1,
    minWidth: 150,
  },
  fullCard: {
    width: '100%',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    gap: 6,
  },
  iconChip: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 1,
  },
  cardTag: {
    fontSize: 11,
    fontWeight: '600',
  },
  cardTitle: {
    fontSize: 12.5,
    fontWeight: '500',
    marginBottom: 2,
  },
  cardPrimaryVal: {
    fontSize: 22,
    letterSpacing: -0.5,
    lineHeight: 28,
    marginBottom: 4,
  },
  cardSubText: {
    fontSize: 11.5,
    fontWeight: '500',
  },
});

/**
 * @file InsightCard.tsx
 * @description Refined neobank metric tile supporting 2-column grid and full-width layouts
 * with tabular numerals and subtle tap affordance.
 */

import React from 'react';
import { StyleSheet, View, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../ThemedText';
import { ThemeColors } from '../../constants/theme';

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
  return (
    <TouchableOpacity
      activeOpacity={0.82}
      onPress={onPress}
      style={[
        styles.card,
        fullWidth ? styles.fullCard : styles.halfCard,
        {
          backgroundColor: c.card,
          borderColor: c.border,
        },
      ]}
      accessibilityRole="button"
      accessibilityLabel={`${title}: ${primaryVal}`}
    >
      <View style={styles.cardHeader}>
        <View style={[styles.iconBox, { backgroundColor: iconColor + '1A' }]}>
          <Ionicons name={icon} size={17} color={iconColor} />
        </View>
        <View style={styles.headerRight}>
          <View style={[styles.tagPill, { backgroundColor: iconColor + '14' }]}>
            <Text style={[styles.cardTag, { color: iconColor }]} numberOfLines={1}>
              {tag}
            </Text>
          </View>
          {fullWidth && <Ionicons name="chevron-forward" size={16} color={c.textMuted} />}
        </View>
      </View>

      <Text style={[styles.cardTitle, { color: c.textMuted }]} numberOfLines={1}>
        {title}
      </Text>

      <Text
        style={[
          styles.cardPrimaryVal,
          { color: primaryValColor || c.text },
        ]}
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
    </TouchableOpacity>
  );
});

InsightCard.displayName = 'InsightCard';

const styles = StyleSheet.create({
  card: {
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
  },
  halfCard: {
    width: '48.2%',
  },
  fullCard: {
    width: '100%',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
    gap: 6,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 1,
  },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: 11,
    justifyContent: 'center',
    alignItems: 'center',
  },
  tagPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    maxWidth: 105,
  },
  cardTag: {
    fontSize: 9.5,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  cardTitle: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 3,
  },
  cardPrimaryVal: {
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: -0.5,
    marginBottom: 4,
    fontVariant: ['tabular-nums'],
  },
  cardSubText: {
    fontSize: 11,
    fontWeight: '600',
  },
});

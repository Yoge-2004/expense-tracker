import React from 'react';
import { StyleSheet, View, ViewStyle, StyleProp, StatusBar } from 'react-native';
import { Colors, ThemeColors } from '../constants/theme';
import { useOptionalPreferences, BackgroundAssetConfig } from '../context/theme/PreferencesContext';
import { AmbientAura } from './primitives/AmbientAura';
import { ThemedText as Text } from './primitives/ThemedText';
import { SignaturePulseMark } from './ui/motion/SignatureLoader';

interface ImmersiveLoaderProps {
  message?: string;
  subMessage?: string;
  fullScreen?: boolean;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
  customColors?: ThemeColors;
  theme?: 'dark' | 'light';
  backgroundAsset?: BackgroundAssetConfig;
}

/**
 * Editorial full-screen / compact loader powered by SignaturePulseMark (Reanimated 4 UI thread).
 * Replaces the generic double-ring spinner with a calm private-bank waveform emblem.
 */
export const ImmersiveLoader: React.FC<ImmersiveLoaderProps> = ({
  message = 'Syncing ledger...',
  subMessage,
  fullScreen = true,
  compact = false,
  style,
  customColors,
  theme: propTheme,
  backgroundAsset: propBgAsset,
}) => {
  const prefs = useOptionalPreferences();
  const theme = propTheme || prefs?.theme || 'dark';
  const c = customColors || prefs?.themeColors || Colors[theme];
  const bgAsset = propBgAsset || prefs?.backgroundAsset;

  const content = (
    <View style={[styles.centerBox, compact && styles.compactBox, style]}>
      <View
        style={[
          styles.emblemHalo,
          compact ? styles.emblemCompact : styles.emblemFull,
          { backgroundColor: c.cardTotalBg },
        ]}
      >
        <SignaturePulseMark
          color={c.primary}
          accentColor={c.accent}
          size={compact ? 'md' : 'lg'}
        />
      </View>

      {message ? (
        <Text
          display={!compact}
          style={[
            styles.messageText,
            compact ? styles.messageCompact : styles.messageFull,
            { color: c.text },
          ]}
        >
          {message}
        </Text>
      ) : null}

      {subMessage && !compact ? (
        <Text style={[styles.subMessageText, { color: c.textMuted }]}>
          {subMessage}
        </Text>
      ) : null}
    </View>
  );

  if (fullScreen) {
    return (
      <View style={[styles.fullScreenWrapper, { backgroundColor: c.bg }]}>
        <StatusBar barStyle={theme === 'light' ? 'dark-content' : 'light-content'} />
        <AmbientAura customColors={c} theme={theme} backgroundAsset={bgAsset} />
        {content}
      </View>
    );
  }

  return content;
};

const styles = StyleSheet.create({
  fullScreenWrapper: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  centerBox: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  compactBox: {
    gap: 10,
    paddingVertical: 14,
  },
  emblemHalo: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  emblemFull: {
    width: 84,
    height: 84,
    borderRadius: 28,
  },
  emblemCompact: {
    width: 58,
    height: 58,
    borderRadius: 20,
  },
  messageText: {
    textAlign: 'center',
  },
  messageFull: {
    fontSize: 19,
    fontWeight: '600',
    letterSpacing: -0.3,
  },
  messageCompact: {
    fontSize: 13,
    fontWeight: '600',
  },
  subMessageText: {
    fontSize: 12.5,
    textAlign: 'center',
    maxWidth: 250,
    lineHeight: 18,
  },
});

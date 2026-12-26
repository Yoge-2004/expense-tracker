/**
 * @file CursorStyleModal.tsx
 * @description Centered dialog / bottom sheet allowing users to select built-in
 * cursor designs, upload or link their own custom mouse cursor (with size and
 * hotspot controls), and toggle touchscreen long-press tooltips.
 */

import React, { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { ThemedText as Text } from '../ThemedText';
import { ThemeColors, ensureColorContrast, radius } from '../../constants/theme';
import { AnimatedSheetModal, AppButton, AppInput, LuxurySwitch, ModalHeader } from '../ui';
import {
  CURSOR_STYLE_OPTIONS,
  CursorStyleId,
  getFocusRingStyle,
  getPointerCursorStyle,
  readPressState,
  useCursorPreference,
  usePointerAndFocusState,
} from '../../hooks/useDesktopInteractions';

export interface CursorStyleModalProps {
  visible: boolean;
  onClose: () => void;
  colors: ThemeColors;
  isLight: boolean;
}

const CURSOR_SIZES = [20, 28, 36, 44] as const;

export const CursorStyleModal: React.FC<CursorStyleModalProps> = ({
  visible,
  onClose,
  colors: c,
  isLight,
}) => {
  const {
    cursorStyle,
    customCursor,
    touchTooltipsEnabled,
    setCursorStyle,
    setCustomCursor,
    setTouchTooltipsEnabled,
  } = useCursorPreference();

  const [urlInput, setUrlInput] = useState(
    customCursor?.imageUri?.startsWith('http') ? customCursor.imageUri : ''
  );
  const [customError, setCustomError] = useState<string | null>(null);
  const [size, setSize] = useState<number>(customCursor?.size ?? 28);
  const [hotspotMode, setHotspotMode] = useState<'tip' | 'center'>(
    customCursor && customCursor.hotspotX > 6 ? 'center' : 'tip'
  );

  const accent = ensureColorContrast(c.primary, c.card, 4.5);

  const computeHotspot = (targetSize: number, mode: 'tip' | 'center') =>
    mode === 'center'
      ? { hotspotX: Math.round(targetSize / 2), hotspotY: Math.round(targetSize / 2) }
      : { hotspotX: 3, hotspotY: 3 };

  const handlePickCursorImage = async () => {
    setCustomError(null);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.9,
        base64: true,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const mime = asset.mimeType || 'image/png';
      const imageUri = asset.base64
        ? `data:${mime};base64,${asset.base64}`
        : asset.uri;
      const hs = computeHotspot(size, hotspotMode);
      setCustomCursor({
        imageUri,
        name: asset.fileName || 'Uploaded cursor',
        size,
        ...hs,
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch {
      setCustomError('Could not open image picker. You can also paste an HTTPS image or SVG URL below.');
    }
  };

  const handleApplyUrl = () => {
    const trimmed = urlInput.trim();
    if (!trimmed) {
      setCustomError('Enter an https:// image/SVG URL or upload an image.');
      return;
    }
    if (!/^https?:\/\//i.test(trimmed) && !/^data:image\//i.test(trimmed)) {
      setCustomError('URL must start with https:// or data:image/.');
      return;
    }
    setCustomError(null);
    const hs = computeHotspot(size, hotspotMode);
    setCustomCursor({
      imageUri: trimmed,
      name: 'Custom URL cursor',
      size,
      ...hs,
    });
    Haptics.selectionAsync().catch(() => {});
  };

  const handleChangeSize = (nextSize: number) => {
    setSize(nextSize);
    if (customCursor) {
      const hs = computeHotspot(nextSize, hotspotMode);
      setCustomCursor({ ...customCursor, size: nextSize, ...hs });
    }
  };

  const handleChangeHotspot = (nextMode: 'tip' | 'center') => {
    setHotspotMode(nextMode);
    if (customCursor) {
      const hs = computeHotspot(size, nextMode);
      setCustomCursor({ ...customCursor, ...hs });
    }
  };

  const handleRemoveCustom = () => {
    setCustomCursor(null);
    setUrlInput('');
    setCustomError(null);
    Haptics.selectionAsync().catch(() => {});
  };

  return (
    <AnimatedSheetModal
      visible={visible}
      onClose={onClose}
      sheetStyle={[
        styles.sheet,
        { backgroundColor: c.card, borderColor: c.border },
      ]}
    >
      <ModalHeader
        colors={c}
        title="Pointer & tooltips"
        subtitle="Pick a built-in cursor or add your own custom pointer image"
        onClose={onClose}
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.body}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.optionsList}>
          {CURSOR_STYLE_OPTIONS.map((opt) => (
            <CursorOptionCard
              key={opt.id}
              id={opt.id}
              label={opt.label}
              description={opt.description}
              selected={cursorStyle === opt.id}
              colors={c}
              accent={accent}
              onSelect={() => {
                Haptics.selectionAsync().catch(() => {});
                setCursorStyle(opt.id);
              }}
            />
          ))}
        </View>

        {/* User Custom Cursor Section */}
        <View
          style={[
            styles.customSection,
            {
              backgroundColor: c.surface,
              borderColor: cursorStyle === 'custom' ? accent : c.border,
            },
          ]}
        >
          <View style={styles.customHeader}>
            <View style={[styles.previewBox, { backgroundColor: c.bg, borderColor: c.border, borderWidth: StyleSheet.hairlineWidth }]}>
              {customCursor?.imageUri ? (
                <Image
                  source={{ uri: customCursor.imageUri }}
                  style={{ width: Math.min(30, size), height: Math.min(30, size) }}
                  resizeMode="contain"
                />
              ) : (
                <Ionicons name="add-circle-outline" size={20} color={accent} />
              )}
            </View>
            <View style={styles.optionTextWrap}>
              <Text style={[styles.optionTitle, { color: c.text }]}>
                {customCursor ? customCursor.name : 'Add your own cursor'}
              </Text>
              <Text style={[styles.optionDesc, { color: c.textMuted }]}>
                Upload a PNG, WebP, or SVG icon—or paste an image URL—and tune size &amp; click hotspot.
              </Text>
            </View>
            {customCursor ? (
              <Pressable
                focusable
                accessibilityRole="button"
                accessibilityLabel="Use custom cursor"
                onPress={() => setCursorStyle('custom')}
              >
                <Ionicons
                  name={cursorStyle === 'custom' ? 'checkmark-circle' : 'ellipse-outline'}
                  size={20}
                  color={cursorStyle === 'custom' ? accent : c.textMuted}
                />
              </Pressable>
            ) : null}
          </View>

          <View style={styles.customActionsRow}>
            <AppButton
              colors={c}
              label={customCursor ? 'Replace image' : 'Upload cursor image'}
              icon="image-outline"
              variant="tonal"
              size="sm"
              onPress={() => { void handlePickCursorImage(); }}
              style={{ flex: 1 }}
            />
            {customCursor ? (
              <AppButton
                colors={c}
                label="Remove"
                icon="trash-outline"
                variant="danger"
                size="sm"
                onPress={handleRemoveCustom}
              />
            ) : null}
          </View>

          <View style={styles.urlRow}>
            <View style={{ flex: 1 }}>
              <AppInput
                colors={c}
                value={urlInput}
                onChangeText={setUrlInput}
                placeholder="https://example.com/cursor.png"
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>
            <AppButton
              colors={c}
              label="Apply URL"
              variant="primary"
              size="sm"
              onPress={handleApplyUrl}
            />
          </View>

          {customError ? (
            <Text style={[styles.errorText, { color: c.danger }]}>{customError}</Text>
          ) : null}

          {/* Size & Click Hotspot Controls */}
          <View style={styles.tuningRow}>
            <View style={styles.tuningGroup}>
              <Text style={[styles.tuningLabel, { color: c.textMuted }]}>Size</Text>
              <View style={styles.pillRow}>
                {CURSOR_SIZES.map((s) => {
                  const active = size === s;
                  return (
                    <Pressable
                      key={s}
                      focusable
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      onPress={() => handleChangeSize(s)}
                      style={[
                        styles.miniPill,
                        getPointerCursorStyle(false),
                        {
                          backgroundColor: active ? c.primary : c.bg,
                          borderColor: active ? c.primary : c.border,
                        },
                      ]}
                    >
                      <Text
                        numeric
                        style={[
                          styles.miniPillText,
                          { color: active ? c.onPrimary : c.text },
                        ]}
                      >
                        {s}px
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.tuningGroup}>
              <Text style={[styles.tuningLabel, { color: c.textMuted }]}>Click hotspot</Text>
              <View style={styles.pillRow}>
                {(['tip', 'center'] as const).map((mode) => {
                  const active = hotspotMode === mode;
                  return (
                    <Pressable
                      key={mode}
                      focusable
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      onPress={() => handleChangeHotspot(mode)}
                      style={[
                        styles.miniPill,
                        getPointerCursorStyle(false),
                        {
                          backgroundColor: active ? c.primary : c.bg,
                          borderColor: active ? c.primary : c.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.miniPillText,
                          { color: active ? c.onPrimary : c.text },
                        ]}
                      >
                        {mode === 'tip' ? 'Top-left tip' : 'Center'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>
        </View>

        <View
          style={[
            styles.toggleCard,
            { backgroundColor: c.surface, borderColor: c.border },
          ]}
        >
          <View style={styles.toggleTextWrap}>
            <Text style={[styles.toggleTitle, { color: c.text }]}>
              Touchscreen long-press tooltips
            </Text>
            <Text style={[styles.toggleSub, { color: c.textMuted }]}>
              Press and hold icon buttons on phones or tablets to preview labels and shortcuts.
            </Text>
          </View>
          <LuxurySwitch
            value={touchTooltipsEnabled}
            onValueChange={setTouchTooltipsEnabled}
            colors={c}
            isLight={isLight}
            accessibilityLabel="Enable touchscreen long-press tooltips"
          />
        </View>
      </ScrollView>
    </AnimatedSheetModal>
  );
};

function CursorOptionCard({
  id,
  label,
  description,
  selected,
  colors: c,
  accent,
  onSelect,
}: {
  id: CursorStyleId;
  label: string;
  description: string;
  selected: boolean;
  colors: ThemeColors;
  accent: string;
  onSelect: () => void;
}) {
  const pointerState = usePointerAndFocusState();

  return (
    <Pressable
      focusable
      {...pointerState.interactiveHandlers}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${label}. ${description}`}
      onPress={onSelect}
      style={(pressState) => {
        const { pressed, hovered, focused } = readPressState(pressState, pointerState);
        return [
          styles.optionCard,
          getPointerCursorStyle(false),
          {
            backgroundColor: selected
              ? c.fillStrong
              : hovered || pressed
                ? c.fillSubtle
                : c.surface,
            borderColor: selected ? accent : c.border,
          },
          getFocusRingStyle(focused, accent, 14),
        ];
      }}
    >
      <CursorGlyphPreview id={id} accent={accent} text={c.text} surface={c.bg} />
      <View style={styles.optionTextWrap}>
        <Text style={[styles.optionTitle, { color: c.text }]}>{label}</Text>
        <Text style={[styles.optionDesc, { color: c.textMuted }]}>{description}</Text>
      </View>
      <Ionicons
        name={selected ? 'checkmark-circle' : 'ellipse-outline'}
        size={20}
        color={selected ? accent : c.textMuted}
      />
    </Pressable>
  );
}

function CursorGlyphPreview({
  id,
  accent,
  text,
  surface,
}: {
  id: CursorStyleId;
  accent: string;
  text: string;
  surface: string;
}) {
  if (id === 'system') {
    return (
      <View style={[styles.previewBox, { backgroundColor: surface }]}>
        <Ionicons name="navigate-outline" size={18} color={text} style={{ transform: [{ rotate: '-45deg' }] }} />
      </View>
    );
  }
  if (id === 'minimal') {
    return (
      <View style={[styles.previewBox, { backgroundColor: surface }]}>
        <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: accent }} />
      </View>
    );
  }
  if (id === 'high-contrast') {
    return (
      <View style={[styles.previewBox, { backgroundColor: surface }]}>
        <View
          style={{
            width: 24,
            height: 24,
            borderRadius: 12,
            borderWidth: 2.5,
            borderColor: text,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: accent }} />
        </View>
      </View>
    );
  }
  return (
    <View style={[styles.previewBox, { backgroundColor: surface }]}>
      <View
        style={{
          width: 20,
          height: 20,
          borderRadius: 10,
          borderWidth: 1.5,
          borderColor: accent,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <View style={{ width: 5, height: 5, borderRadius: 2.5, backgroundColor: accent }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    maxWidth: 560,
    borderWidth: StyleSheet.hairlineWidth,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
  },
  scroll: {
    maxHeight: 560,
  },
  body: {
    paddingHorizontal: 20,
    paddingBottom: 24,
    gap: 14,
  },
  optionsList: {
    gap: 10,
  },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  previewBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    overflow: 'hidden',
  },
  optionTextWrap: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  optionTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  optionDesc: {
    fontSize: 12,
    lineHeight: 16,
  },
  customSection: {
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    gap: 12,
  },
  customHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  customActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  urlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '500',
  },
  tuningRow: {
    gap: 10,
  },
  tuningGroup: {
    gap: 6,
  },
  tuningLabel: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  miniPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
  },
  miniPillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  toggleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  toggleTextWrap: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  toggleTitle: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  toggleSub: {
    fontSize: 12,
    lineHeight: 16,
  },
});

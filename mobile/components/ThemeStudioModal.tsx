/**
 * @file ThemeStudioModal.tsx
 * @description Interactive Appearance & Theming Studio modal for the mobile app.
 *
 * Allows users to customize:
 * 1. Typography: Modern Grotesk, Editorial Serif, Financial Monospace, and System default fonts.
 * 2. Atmospheric Backgrounds: Curated background mesh presets or custom user-uploaded wallpapers / GIFs.
 * 3. Smart Palette Extraction: Zero-native-dependency client-side quantization extracting vibrant
 *    primary, accent, card surface tint, and border accents directly from background assets.
 * 4. Element Colors Customizer: Fine-tune or override individual UI element colors.
 */

import React from 'react';
import {
  Image,
  View,
  TouchableOpacity,
  useWindowDimensions,
} from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ThemedText as Text, ThemedTextInput as TextInput } from './ThemedText';
import { createThemeColors } from '../context/PreferencesContext';
import { ThemedScrollView } from './ThemedScrollbar';
import { getCurrencySymbol } from '../services/currency';
import { TypographyTab } from './theme-studio/TypographyTab';
import { AtmosphereTab } from './theme-studio/AtmosphereTab';
import { ColorsTab } from './theme-studio/ColorsTab';
import { themeStudioStyles as styles } from './theme-studio/styles';
import { AnimatedSheetModal, ModalHeader, PressScale } from './ui';
import { useThemeStudioController } from '../hooks/useThemeStudioController';

interface ThemeStudioModalProps {
  visible: boolean;
  onClose: () => void;
}

export const ThemeStudioModal: React.FC<ThemeStudioModalProps> = ({ visible, onClose }) => {
  const ctrl = useThemeStudioController(visible);
  const { width } = useWindowDimensions();
  const isWide = width >= 640;
  const c = ctrl.colors;

  return (
    <AnimatedSheetModal
      visible={visible}
      onClose={onClose}
      handleColor={c.textMuted + '40'}
      sheetStyle={[
        styles.sheetContainer,
        {
          backgroundColor: c.surface,
          maxWidth: isWide ? 620 : '100%',
          height: isWide ? 680 : '89%',
        },
      ]}
    >
      {/* Header */}
      <View style={[styles.headerRow, { borderBottomColor: c.border, paddingBottom: 0 }]}>
        <View style={{ flex: 1 }}>
          <ModalHeader
            colors={c}
            title="Appearance studio"
            subtitle="Fonts, wallpapers, and custom color palettes"
            icon="color-palette-outline"
            onClose={onClose}
            closeLabel="Close Studio"
          />
        </View>
      </View>

      {/* Studio Navigation Tabs */}
      <View style={[styles.tabsBar, { backgroundColor: c.inputBg }]}>
        {(
          [
            { id: 'typography', label: 'Typography', icon: 'text-outline' },
            { id: 'atmosphere', label: 'Atmosphere', icon: 'image-outline' },
            { id: 'colors', label: 'Palette', icon: 'sparkles-outline' },
          ] as const
        ).map((tab) => {
          const isActive = ctrl.activeTab === tab.id;
          return (
            <TouchableOpacity
              key={tab.id}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                ctrl.setActiveTab(tab.id);
              }}
              style={[
                styles.tabItem,
                isActive && { backgroundColor: c.cardTotalBg },
              ]}
              accessibilityRole="button"
              accessibilityLabel={`Studio Tab: ${tab.label}`}
            >
              <Ionicons
                name={tab.icon}
                size={14}
                color={isActive ? c.primary : c.textMuted}
              />
              <Text
                style={[
                  styles.tabItemText,
                  { color: isActive ? c.text : c.textMuted, fontWeight: isActive ? '700' : '500' },
                ]}
              >
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Tab Content */}
      <ThemedScrollView
        style={styles.scrollArea}
        containerStyle={{ flex: 1, width: '100%' }}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Save-as-theme prompt shown immediately after picking/extracting a wallpaper */}
        {ctrl.pendingSavePrompt && (
          <Animated.View
            entering={FadeInDown.duration(220)}
            style={{
              backgroundColor: c.cardTotalBg,
              borderRadius: 20,
              padding: 14,
              marginBottom: 16,
              gap: 10,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Image
                source={{ uri: ctrl.pendingSavePrompt.uri }}
                style={{ width: 44, height: 44, borderRadius: 12 }}
                resizeMode="cover"
              />
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={{ fontSize: 13.5, fontWeight: '700', color: c.text }}>
                  Save this wallpaper theme?
                </Text>
                <View style={{ flexDirection: 'row', gap: 5, flexWrap: 'wrap' }}>
                  {(() => {
                    const preview = ctrl.pendingSavePrompt.palette
                      ? createThemeColors(ctrl.theme, ctrl.pendingSavePrompt.palette)
                      : c;
                    return [
                      preview.primary,
                      preview.accent,
                      preview.highlight,
                      preview.cardTotalBg,
                      preview.cardCountBg,
                      preview.card,
                    ].map((hex, i) => (
                      <View
                        key={`${hex}-${i}`}
                        style={{
                          width: 16,
                          height: 16,
                          borderRadius: 8,
                          backgroundColor: hex,
                          borderWidth: 1,
                          borderColor: c.border,
                        }}
                      />
                    ));
                  })()}
                </View>
              </View>
            </View>
            <TextInput
              value={ctrl.pendingThemeName}
              onChangeText={ctrl.setPendingThemeName}
              placeholder="Theme name"
              placeholderTextColor={c.textMuted}
              maxLength={40}
              style={[styles.urlInput, { backgroundColor: c.surface, color: c.text }]}
            />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <PressScale
                onPress={() => ctrl.setPendingSavePrompt(null)}
                style={[styles.resetButton, { flex: 1, justifyContent: 'center', backgroundColor: c.surface }]}
                accessibilityLabel="Keep wallpaper without saving"
              >
                <Text style={[styles.resetButtonText, { color: c.textMuted }]}>Not now</Text>
              </PressScale>
              <PressScale
                onPress={() => void ctrl.handleSavePendingTheme()}
                haptic="medium"
                style={[styles.doneButton, { flex: 1.4, alignItems: 'center', backgroundColor: c.primary }]}
                accessibilityLabel="Save wallpaper theme"
              >
                <Text style={[styles.doneButtonText, { color: c.onPrimary }]}>Save theme</Text>
              </PressScale>
            </View>
          </Animated.View>
        )}

        {/* 1. TYPOGRAPHY TAB */}
        {ctrl.activeTab === 'typography' && (
          <Animated.View key="tab-typography" entering={FadeIn.duration(180)}>
            <TypographyTab
              colors={c}
              currencySymbol={getCurrencySymbol(ctrl.currency)}
              fontChoice={ctrl.fontChoice}
              customFontFamily={ctrl.customFontFamily}
              isFontLoading={ctrl.isFontLoading}
              fontStatusMsg={ctrl.fontStatusMsg}
              onSelectFont={ctrl.handleSelectFont}
              onImportCustomFont={ctrl.handleImportCustomFont}
            />
          </Animated.View>
        )}

        {/* 2. ATMOSPHERE TAB */}
        {ctrl.activeTab === 'atmosphere' && (
          <Animated.View key="tab-atmosphere" entering={FadeIn.duration(180)}>
            <AtmosphereTab
              colors={c}
              isLight={ctrl.isLight}
              backgroundAsset={ctrl.backgroundAsset}
              customUrl={ctrl.customUrl}
              isExtracting={ctrl.isExtracting}
              extractSuccess={ctrl.extractSuccess}
              extractIsError={ctrl.extractIsError}
              onSelectPreset={ctrl.handleSelectPreset}
              onPickLocalImage={ctrl.handlePickLocalImage}
              onChangeCustomUrl={ctrl.setCustomUrl}
              onApplyCustomUrl={ctrl.handleApplyCustomUrl}
              onSetOverlayOpacity={ctrl.handleSetOverlayOpacity}
              onSetBlurIntensity={ctrl.handleSetBlurIntensity}
              onExtractFromUri={ctrl.handleExtractFromUri}
            />
          </Animated.View>
        )}

        {/* 3. ELEMENT COLORS TAB */}
        {ctrl.activeTab === 'colors' && (
          <Animated.View key="tab-colors" entering={FadeIn.duration(180)}>
            <ColorsTab
              colors={c}
              isLight={ctrl.isLight}
              customPalette={ctrl.customPalette}
              themeProfiles={ctrl.themeProfiles}
              profileName={ctrl.profileName}
              editingProfileId={ctrl.editingProfileId}
              colorTarget={ctrl.colorTarget}
              customHexInput={ctrl.customHexInput}
              extractSuccess={ctrl.extractSuccess}
              toPickerHex={ctrl.toPickerHex}
              onChangeProfileName={ctrl.setProfileName}
              onSaveProfile={ctrl.saveThemeProfile}
              onCancelEditProfile={ctrl.cancelEditProfile}
              onApplyProfile={(profile) => void ctrl.applyThemeProfile(profile)}
              onEditProfile={ctrl.editThemeProfile}
              onDeleteProfile={(profile) => void ctrl.deleteThemeProfile(profile)}
              onSelectColorTarget={(target, hex) => {
                ctrl.setColorTarget(target);
                ctrl.setCustomHexInput(hex);
              }}
              onChangeCustomHex={ctrl.setCustomHexInput}
              onApplyCustomHex={(hexOverride) => void ctrl.handleApplyCustomHex(hexOverride)}
              onToggleTheme={ctrl.toggleTheme}
            />
          </Animated.View>
        )}
      </ThemedScrollView>

      {/* Footer Actions */}
      <View style={[styles.footerRow, { borderTopColor: c.border }]}>
        <PressScale
          onPress={ctrl.handleResetDefaults}
          style={[styles.resetButton, { backgroundColor: c.inputBg }]}
          accessibilityLabel="Reset appearance to defaults"
        >
          <Ionicons name="refresh-outline" size={15} color={c.textMuted} />
          <Text style={[styles.resetButtonText, { color: c.textMuted }]}>Reset</Text>
        </PressScale>

        <PressScale
          onPress={async () => {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            await ctrl.applyCustomTheme();
            onClose();
          }}
          style={[styles.doneButton, { backgroundColor: c.primary }]}
          accessibilityLabel="Done"
        >
          <Text style={[styles.doneButtonText, { color: c.onPrimary }]}>Done</Text>
        </PressScale>
      </View>
    </AnimatedSheetModal>
  );
};

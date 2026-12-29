/**
 * @file ErrorBoundary.tsx
 * @description Theme-aware React Error Boundary for both root-level recovery and
 * compact per-section isolation (so a chart or modal error never blanks the whole screen).
 */

import React, { Component, ErrorInfo, ReactNode } from 'react';
import { Linking, ScrollView, Share, StatusBar, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ThemedText as Text } from './primitives/ThemedText';
import { AppButton, PressScale } from './ui';
import { Colors, ensureColorContrast, type ThemeColors } from '../constants/theme';
import { FALLBACK_RELEASES_URL } from '../services/update/releaseMetadata';
import { getErrorMessage } from '../utils/errorMessage';
import { errorBoundaryStyles as styles } from './errorBoundaryStyles';

interface Props {
  children: ReactNode;
  /** Compact inline fallback card for individual dashboard sections. */
  compact?: boolean;
  /** Friendly name of the section (e.g. "Analytics charts"). */
  sectionName?: string;
  /** Optional active theme colors (defaults cleanly to Velvet Plum dark). */
  colors?: ThemeColors;
  fallback?: (error: Error, resetError: () => void) => ReactNode;
  onError?: (error: Error, errorInfo: ErrorInfo) => void;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
  showDetails: boolean;
}

/** React error boundary catching render exceptions and presenting a safe recovery fallback UI. */
export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
    errorInfo: null,
    showDetails: false,
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      error,
      errorInfo: null,
      showDetails: false,
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    this.setState({ errorInfo });
    console.error('[ErrorBoundary] Uncaught UI Exception:', error, errorInfo);
    try {
      this.props.onError?.(error, errorInfo);
    } catch (loggingError) {
      console.error('[ErrorBoundary] Failed in onError callback:', loggingError);
    }
  }

  public resetError = (): void => {
    Haptics.selectionAsync().catch(() => {});
    this.setState({
      hasError: false,
      error: null,
      errorInfo: null,
      showDetails: false,
    });
  };

  public openReleases = async (): Promise<void> => {
    try {
      await Linking.openURL(FALLBACK_RELEASES_URL);
    } catch {
      // Ignore if no browser/handler is available on device
    }
  };

  public shareDiagnostics = async (): Promise<void> => {
    const { error, errorInfo } = this.state;
    const report =
      `ExpenseTracker Diagnostic Report\n` +
      `Time: ${new Date().toISOString()}\n` +
      `Section: ${this.props.sectionName || 'App root'}\n` +
      `Message: ${error?.message || 'Unknown error'}\n` +
      `Stack:\n${error?.stack || 'Unavailable'}\n\n` +
      `Component stack:\n${errorInfo?.componentStack || 'Unavailable'}\n`;
    try {
      await Share.share({ title: 'ExpenseTracker diagnostics', message: report });
    } catch {
      // Ignore user cancellation
    }
  };

  public render(): ReactNode {
    const { hasError, error, errorInfo, showDetails } = this.state;
    if (!hasError) return this.props.children;
    if (this.props.fallback && error) return this.props.fallback(error, this.resetError);

    const c = this.props.colors || Colors.dark;
    const dangerInk = ensureColorContrast(c.danger, c.cardCountBg, 4.5);
    const primaryInk = ensureColorContrast(c.primary, c.bg, 4.5);
    const friendlyMsg = getErrorMessage(error, 'Something unexpected happened in this view.');

    if (this.props.compact) {
      return (
        <View style={[styles.compactCard, { backgroundColor: c.card }]}>
          <View style={[styles.compactIcon, { backgroundColor: c.cardCountBg }]}>
            <Ionicons name="alert-circle-outline" size={20} color={dangerInk} />
          </View>
          <View style={styles.compactText}>
            <Text style={[styles.compactTitle, { color: c.text }]}>
              Couldn’t show {this.props.sectionName || 'this section'}
            </Text>
            <Text style={[styles.compactSub, { color: c.textMuted }]} numberOfLines={2}>
              {friendlyMsg}
            </Text>
          </View>
          <AppButton
            colors={c}
            label="Retry"
            variant="tonal"
            size="sm"
            onPress={this.resetError}
          />
        </View>
      );
    }

    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: c.bg }]}>
        <StatusBar barStyle="light-content" />
        <View style={styles.container}>
          <View style={[styles.iconBox, { backgroundColor: c.cardCountBg }]}>
            <Ionicons name="warning-outline" size={34} color={dangerInk} />
          </View>

          <Text display style={[styles.title, { color: c.text }]}>
            Something interrupted this screen
          </Text>
          <Text style={[styles.subtitle, { color: c.textMuted }]}>
            Your saved records and session are safe. Reload the view to pick back up.
          </Text>

          <View style={[styles.messageBox, { backgroundColor: c.card }]}>
            <Ionicons name="information-circle-outline" size={18} color={dangerInk} />
            <Text style={[styles.messageText, { color: c.text }]} numberOfLines={3}>
              {friendlyMsg}
            </Text>
          </View>

          <PressScale
            onPress={() => this.setState({ showDetails: !showDetails })}
            style={styles.detailsToggle}
            accessibilityLabel="Toggle technical details"
          >
            <Text style={[styles.detailsToggleText, { color: primaryInk }]}>
              {showDetails ? 'Hide technical details' : 'Show technical details'}
            </Text>
            <Ionicons
              name={showDetails ? 'chevron-up' : 'chevron-down'}
              size={14}
              color={primaryInk}
            />
          </PressScale>

          {showDetails && (
            <ScrollView
              style={[styles.stackScroll, { backgroundColor: c.inputBg }]}
              showsVerticalScrollIndicator={false}
            >
              <Text style={[styles.stackText, { color: c.textMuted }]}>
                {error?.stack || 'No JavaScript stack available.'}
              </Text>
              {errorInfo?.componentStack && (
                <>
                  <Text style={[styles.stackHeader, { color: primaryInk }]}>
                    Component trace
                  </Text>
                  <Text style={[styles.stackText, { color: c.textMuted }]}>
                    {errorInfo.componentStack}
                  </Text>
                </>
              )}
            </ScrollView>
          )}

          <View style={styles.actions}>
            <AppButton
              colors={c}
              label="Reload view"
              icon="refresh-outline"
              variant="primary"
              size="lg"
              onPress={this.resetError}
            />
            <AppButton
              colors={c}
              label="Open releases"
              icon="cloud-download-outline"
              variant="tonal"
              size="md"
              onPress={() => void this.openReleases()}
            />
            <AppButton
              colors={c}
              label="Share details"
              icon="share-outline"
              variant="tonal"
              size="md"
              onPress={() => void this.shareDiagnostics()}
            />
          </View>
        </View>
      </SafeAreaView>
    );
  }
}

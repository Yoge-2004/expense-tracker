/**
 * @file FormattedReleaseNotes.tsx
 * @description Structured release notes and changelog viewer supporting GitHub Flavored Markdown:
 * headings (H1-H6 & setext), GFM tables with smart scrolling & selectable cells, fenced code blocks,
 * blockquotes & GitHub alerts, nested & task lists, horizontal rules, nested bold/italic/strikethrough/code,
 * links, images, autolinks, #PR references, @mentions, HTML entities, and compare links.
 */

import React, { memo, useMemo } from 'react';
import {
  Linking,
  ScrollView,
  StyleProp,
  StyleSheet,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ReleaseBlockView } from './release-notes/MarkdownBlockViews';
import { styles } from './release-notes/releaseNotesStyles';
import { ThemedText as Text } from './ThemedText';
import { ThemeColors, ensureColorContrast } from '../constants/theme';
import { softWrapLongWords } from '../services/appUpdate';
import {
  AlertType,
  InlineToken,
  MarkdownBlock,
  TableAlignment,
  isSafeUrl,
  parseInlineTokens,
  parseMarkdownBlocks,
  plainTextFromMarkdown,
} from '../utils/markdownParser';

export type { TableAlignment, AlertType };

export interface FormattedReleaseNotesProps {
  rawNotes: string;
  colors: ThemeColors;
  maxHeight?: number;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}

export interface ParsedBlock extends MarkdownBlock {
  icon?: keyof typeof Ionicons.glyphMap;
}

interface InheritedTextStyle {
  bold: boolean;
  italic: boolean;
  strike: boolean;
}

const DEFAULT_INHERITED: InheritedTextStyle = {
  bold: false,
  italic: false,
  strike: false,
};

function getHeadingIcon(plainHeadingText: string): keyof typeof Ionicons.glyphMap {
  const lower = plainHeadingText.toLowerCase();
  if (lower.includes('changed') || lower.includes('new') || lower.includes('feature') || lower.includes('highlight')) {
    return 'sparkles-outline';
  }
  if (lower.includes('fix') || lower.includes('bug') || lower.includes('security')) {
    return 'shield-checkmark-outline';
  }
  if (lower.includes('perf') || lower.includes('speed') || lower.includes('improv')) {
    return 'flash-outline';
  }
  if (lower.includes('doc') || lower.includes('guide') || lower.includes('note')) {
    return 'document-text-outline';
  }
  if (lower.includes('summary') || lower.includes('artifact') || lower.includes('spec')) {
    return 'layers-outline';
  }
  if (lower.includes('install') || lower.includes('download')) {
    return 'download-outline';
  }
  if (lower.includes('break') || lower.includes('warn') || lower.includes('deprecat')) {
    return 'warning-outline';
  }
  return 'cube-outline';
}

/**
 * Parses raw Markdown release notes into structured presentation blocks with smart heading icons.
 */
export function parseReleaseNotes(notes: string): ParsedBlock[] {
  return parseMarkdownBlocks(notes).map((block) => {
    if (block.type === 'heading') {
      return {
        ...block,
        icon: getHeadingIcon(plainTextFromMarkdown(block.text)),
      };
    }
    return block;
  });
}

export const FormattedReleaseNotes: React.FC<FormattedReleaseNotesProps> = memo(
  function FormattedReleaseNotes({
    rawNotes,
    colors: c,
    maxHeight = 220,
    compact = false,
    style,
  }) {
    const blocks = useMemo(() => parseReleaseNotes(rawNotes), [rawNotes]);

    if (blocks.length === 0) {
      return (
        <View style={[styles.emptyContainer, { backgroundColor: c.inputBg }, style]}>
          <Text style={[styles.emptyText, { color: c.textMuted }]}>
            No release notes provided for this version.
          </Text>
        </View>
      );
    }

    return (
      <View
        style={[
          styles.container,
          { backgroundColor: c.inputBg },
          style,
        ]}
      >
        <ScrollView
          style={[styles.scrollView, { maxHeight }]}
          contentContainerStyle={[styles.scrollContent, compact && styles.compactScroll]}
          nestedScrollEnabled
          persistentScrollbar
          showsVerticalScrollIndicator
          accessibilityLabel="Changelog and release notes"
        >
          {blocks.map((block, index) => (
            <ReleaseBlockView
              key={`${block.type}-${index}`}
              block={block}
              index={index}
              colors={c}
            />
          ))}
        </ScrollView>
      </View>
    );
  }
);

FormattedReleaseNotes.displayName = 'FormattedReleaseNotes';


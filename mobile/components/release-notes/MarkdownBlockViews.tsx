/**
 * @file MarkdownBlockViews.tsx
 * @description Modular GFM block renderers (code blocks, blockquotes, lists, headings) for FormattedReleaseNotes (SRP).
 */
import React from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../primitives/ThemedText';
import { ThemeColors } from '../../constants/theme';
import { AlertType, MarkdownBlock } from '../../utils/markdownParser';
import { InlineFormattedText, openExternalUrl } from './MarkdownInlineText';
import { MarkdownTable } from './MarkdownTable';
import { styles } from './releaseNotesStyles';

export interface ParsedBlock extends MarkdownBlock {
  icon?: keyof typeof Ionicons.glyphMap;
}

function getAlertMeta(
  alertType: AlertType,
  colors: ThemeColors
): { label: string; icon: keyof typeof Ionicons.glyphMap; color: string } {
  switch (alertType) {
    case 'tip':
      return { label: 'Tip', icon: 'bulb-outline', color: colors.success };
    case 'important':
      return { label: 'Important', icon: 'alert-circle-outline', color: colors.primary };
    case 'warning':
      return { label: 'Warning', icon: 'warning-outline', color: colors.warning };
    case 'caution':
      return { label: 'Caution', icon: 'flame-outline', color: colors.danger };
    case 'note':
    default:
      return { label: 'Note', icon: 'information-circle-outline', color: colors.highlight };
  }
}

function CodeBlockView({
  code,
  language,
  colors: c,
}: {
  code: string;
  language?: string;
  colors: ThemeColors;
}) {
  const borderColor = c.inputBorder || c.border;
  return (
    <View style={[styles.codeBlockBox, { backgroundColor: c.bg }]}>
      {language ? (
        <View style={[styles.codeBlockHeader, { backgroundColor: c.cardTotalBg, borderBottomColor: borderColor }]}>
          <Text style={[styles.codeBlockLang, { color: c.textMuted }]}>{language}</Text>
        </View>
      ) : null}
      <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator>
        <Text selectable style={[styles.codeBlockText, { color: c.text }]}>
          {code || ' '}
        </Text>
      </ScrollView>
    </View>
  );
}

function BlockquoteView({
  block,
  colors: c,
}: {
  block: ParsedBlock;
  colors: ThemeColors;
}) {
  const indentPx = Math.min(3, block.depth || 0) * 14;
  if (block.alertType) {
    const meta = getAlertMeta(block.alertType, c);
    return (
      <View
        style={[
          styles.blockquoteBox,
          indentPx > 0 && { marginLeft: indentPx },
          {
            backgroundColor: c.card,
            borderLeftColor: meta.color,
          },
        ]}
      >
        <View style={styles.alertHeader}>
          <Ionicons name={meta.icon} size={14} color={meta.color} />
          <Text style={[styles.alertLabel, { color: meta.color }]}>{meta.label}</Text>
        </View>
        {block.text ? <InlineFormattedText text={block.text} colors={c} fontSize={12} /> : null}
      </View>
    );
  }

  return (
    <View
      style={[
        styles.blockquoteBox,
        indentPx > 0 && { marginLeft: indentPx },
        {
          backgroundColor: c.card,
          borderLeftColor: c.primary,
        },
      ]}
    >
      <InlineFormattedText text={block.text} colors={c} fontSize={12} />
    </View>
  );
}

/** Renders a single parsed GFM release-note block. */
export function ReleaseBlockView({
  block,
  index,
  colors: c,
}: {
  block: ParsedBlock;
  index: number;
  colors: ThemeColors;
}) {
  if (block.type === 'divider') {
    return <View style={[styles.divider, { backgroundColor: c.inputBorder || c.border }]} />;
  }

  if (block.type === 'table' && block.headers) {
    return (
      <MarkdownTable
        headers={block.headers}
        rows={block.rows || []}
        alignments={block.alignments || []}
        colors={c}
      />
    );
  }

  if (block.type === 'code-block') {
    return <CodeBlockView code={block.text} language={block.language} colors={c} />;
  }

  if (block.type === 'blockquote') {
    return <BlockquoteView block={block} colors={c} />;
  }

  if (block.type === 'heading') {
    const level = block.level || 2;
    const isTopHeading = level <= 2;
    const headingFontSize = level === 1 ? 16 : level === 2 ? 14.5 : level === 3 ? 13 : 12.2;

    return (
      <View
        style={[
          styles.headingRow,
          index > 0 && (isTopHeading ? styles.headingSpacing : styles.subheadingSpacing),
          isTopHeading && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border, paddingBottom: 6 },
        ]}
      >
        {isTopHeading ? (
          <View style={[styles.headingIconWrap, { backgroundColor: c.cardTotalBg }]}>
            <Ionicons name={block.icon || 'cube-outline'} size={14} color={c.primary} />
          </View>
        ) : (
          <View style={[styles.subheadingAccentBar, { backgroundColor: c.primary }]} />
        )}
        <View style={styles.bulletBody}>
          <InlineFormattedText
            text={block.text}
            colors={c}
            displayFont={isTopHeading}
            boldDefault={!isTopHeading}
            fontSize={headingFontSize}
          />
        </View>
      </View>
    );
  }

  if (block.type === 'bullet') {
    const depth = Math.min(3, block.depth || 0);
    const indentPx = depth * 14;
    const isTask = block.checked !== undefined;

    return (
      <View style={[styles.bulletRow, indentPx > 0 && { marginLeft: indentPx }]}>
        {isTask ? (
          <Ionicons
            name={block.checked ? 'checkbox' : 'square-outline'}
            size={15}
            color={block.checked ? c.success : c.textMuted}
            style={styles.taskIcon}
          />
        ) : (
          <View
            style={[
              styles.bulletDot,
              depth === 0
                ? { backgroundColor: c.primary }
                : { borderWidth: 1.5, borderColor: c.primary, backgroundColor: 'transparent' },
            ]}
          />
        )}
        <View style={styles.bulletBody}>
          <InlineFormattedText text={block.text} colors={c} />
        </View>
      </View>
    );
  }

  if (block.type === 'ordered') {
    const depth = Math.min(3, block.depth || 0);
    const indentPx = depth * 14;
    return (
      <View style={[styles.bulletRow, indentPx > 0 && { marginLeft: indentPx }]}>
        <Text style={[styles.orderedIndex, { color: c.primary }]}>{block.index}.</Text>
        <View style={styles.bulletBody}>
          <InlineFormattedText text={block.text} colors={c} />
        </View>
      </View>
    );
  }

  if (block.type === 'changelog-link') {
    return (
      <TouchableOpacity
        activeOpacity={0.78}
        onPress={() => block.url && openExternalUrl(block.url)}
        style={[styles.changelogLinkBtn, { backgroundColor: c.cardTotalBg }]}
      >
        <Ionicons name="git-compare-outline" size={15} color={c.primary} />
        <Text style={[styles.changelogLinkText, { color: c.primary }]}>{block.text}</Text>
        <Ionicons name="open-outline" size={13} color={c.textMuted} />
      </TouchableOpacity>
    );
  }

  return (
    <View style={styles.paragraphRow}>
      <InlineFormattedText text={block.text} colors={c} />
    </View>
  );
}

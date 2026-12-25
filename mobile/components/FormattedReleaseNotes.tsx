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

function getAlertMeta(
  alertType: AlertType,
  colors: ThemeColors
): { label: string; icon: keyof typeof Ionicons.glyphMap; color: string } {
  switch (alertType) {
    case 'tip':
      return { label: 'TIP', icon: 'bulb-outline', color: colors.success };
    case 'important':
      return { label: 'IMPORTANT', icon: 'alert-circle-outline', color: colors.primary };
    case 'warning':
      return { label: 'WARNING', icon: 'warning-outline', color: colors.warning };
    case 'caution':
      return { label: 'CAUTION', icon: 'flame-outline', color: colors.danger };
    case 'note':
    default:
      return { label: 'NOTE', icon: 'information-circle-outline', color: colors.highlight };
  }
}

function openExternalUrl(url: string): void {
  if (isSafeUrl(url)) {
    Linking.openURL(url).catch(() => {});
  }
}

function renderTextDecorations(inherited: InheritedTextStyle) {
  return [
    inherited.bold && styles.boldText,
    inherited.italic && styles.italicText,
    inherited.strike && styles.strikeText,
  ];
}

function renderInlineTokens(
  tokens: InlineToken[],
  c: ThemeColors,
  codeTextColor: string,
  inherited: InheritedTextStyle,
  allowSoftWrap: boolean,
  keyPrefix: string
): React.ReactNode[] {
  return tokens.map((token, idx) => {
    const key = `${keyPrefix}-${idx}`;

    switch (token.type) {
      case 'bold':
        return (
          <Text
            key={key}
            style={[
              ...renderTextDecorations({ ...inherited, bold: true }),
              { color: c.text },
            ]}
          >
            {renderInlineTokens(
              token.children,
              c,
              codeTextColor,
              { ...inherited, bold: true },
              allowSoftWrap,
              key
            )}
          </Text>
        );

      case 'italic':
        return (
          <Text
            key={key}
            style={[
              ...renderTextDecorations({ ...inherited, italic: true }),
              { color: c.text },
            ]}
          >
            {renderInlineTokens(
              token.children,
              c,
              codeTextColor,
              { ...inherited, italic: true },
              allowSoftWrap,
              key
            )}
          </Text>
        );

      case 'bold-italic':
        return (
          <Text
            key={key}
            style={[
              ...renderTextDecorations({ ...inherited, bold: true, italic: true }),
              { color: c.text },
            ]}
          >
            {renderInlineTokens(
              token.children,
              c,
              codeTextColor,
              { ...inherited, bold: true, italic: true },
              allowSoftWrap,
              key
            )}
          </Text>
        );

      case 'strike':
        return (
          <Text
            key={key}
            style={[
              ...renderTextDecorations({ ...inherited, strike: true }),
              { color: c.textMuted },
            ]}
          >
            {renderInlineTokens(
              token.children,
              c,
              codeTextColor,
              { ...inherited, strike: true },
              allowSoftWrap,
              key
            )}
          </Text>
        );

      case 'code': {
        const displayCode = allowSoftWrap ? softWrapLongWords(token.value, 28) : token.value;
        return (
          <Text
            key={key}
            style={[
              styles.codeSpan,
              {
                backgroundColor: c.fillStrong,
                color: codeTextColor,
              },
            ]}
          >
            {` ${displayCode} `}
          </Text>
        );
      }

      case 'link':
        return (
          <Text
            key={key}
            accessibilityRole="link"
            onPress={() => openExternalUrl(token.url)}
            style={[
              styles.inlineLink,
              ...renderTextDecorations(inherited),
              { color: c.primary },
            ]}
          >
            {renderInlineTokens(token.label, c, codeTextColor, inherited, allowSoftWrap, key)}
          </Text>
        );

      case 'autolink':
        return (
          <Text
            key={key}
            accessibilityRole="link"
            onPress={() => openExternalUrl(token.url)}
            style={[
              styles.inlineLink,
              ...renderTextDecorations(inherited),
              { color: c.primary },
            ]}
          >
            {allowSoftWrap ? softWrapLongWords(token.url, 28) : token.url}
          </Text>
        );

      case 'image':
        return (
          <Text
            key={key}
            accessibilityRole="link"
            onPress={() => openExternalUrl(token.url)}
            style={[
              styles.inlineLink,
              ...renderTextDecorations(inherited),
              { color: c.primary },
            ]}
          >
            {`[${token.alt}]`}
          </Text>
        );

      case 'pr':
        return (
          <Text
            key={key}
            style={[
              styles.prBadge,
              inherited.italic && styles.italicText,
              inherited.strike && styles.strikeText,
              { color: c.primary },
            ]}
          >
            {token.value}
          </Text>
        );

      case 'mention':
        return (
          <Text
            key={key}
            style={[
              styles.mentionBadge,
              inherited.italic && styles.italicText,
              inherited.strike && styles.strikeText,
              { color: c.primary },
            ]}
          >
            {token.value}
          </Text>
        );

      case 'text':
      default:
        return (
          <Text
            key={key}
            style={[
              ...renderTextDecorations(inherited),
              { color: c.text },
            ]}
          >
            {allowSoftWrap ? softWrapLongWords(token.value, 28) : token.value}
          </Text>
        );
    }
  });
}

function InlineFormattedText({
  text,
  colors: c,
  boldDefault = false,
  align = 'left',
  allowSoftWrap = true,
  selectable = false,
  fontSize,
}: {
  text: string;
  colors: ThemeColors;
  boldDefault?: boolean;
  align?: TableAlignment;
  allowSoftWrap?: boolean;
  selectable?: boolean;
  fontSize?: number;
}) {
  const tokens = useMemo(() => parseInlineTokens(text), [text]);
  const codeTextColor = useMemo(
    () => ensureColorContrast(c.primary, c.surface || c.bg, 4.5),
    [c.primary, c.surface, c.bg]
  );
  const inherited: InheritedTextStyle = {
    ...DEFAULT_INHERITED,
    bold: boldDefault,
  };

  return (
    <Text
      selectable={selectable}
      style={[
        styles.inlineText,
        { color: c.text, textAlign: align },
        fontSize !== undefined && { fontSize, lineHeight: Math.round(fontSize * 1.42) },
        boldDefault && styles.boldText,
      ]}
    >
      {renderInlineTokens(tokens, c, codeTextColor, inherited, allowSoftWrap, 'in')}
    </Text>
  );
}

interface TableLayoutPlan {
  shouldScroll: boolean;
  widths: number[];
  flexes: number[];
}

function computeTableLayout(headers: string[], rows: string[][]): TableLayoutPlan {
  const colCount = headers.length;
  const maxLineLens = new Array<number>(colCount).fill(6);
  const maxWordLens = new Array<number>(colCount).fill(0);

  const inspect = (rawCell: string, colIdx: number) => {
    const plain = plainTextFromMarkdown(rawCell);
    for (const line of plain.split('\n')) {
      if (line.length > maxLineLens[colIdx]) maxLineLens[colIdx] = line.length;
      for (const word of line.split(/\s+/)) {
        if (word.length > maxWordLens[colIdx]) maxWordLens[colIdx] = word.length;
      }
    }
  };

  for (let colIdx = 0; colIdx < headers.length; colIdx++) {
    inspect(headers[colIdx], colIdx);
  }
  for (const row of rows) {
    for (let colIdx = 0; colIdx < row.length; colIdx++) {
      inspect(row[colIdx], colIdx);
    }
  }

  const widths = maxLineLens.map((len, idx) => {
    const maxCap = colCount === 2 && idx === 0 ? 168 : 268;
    return Math.round(Math.max(92, Math.min(maxCap, len * 7.2 + 24)));
  });

  const totalWidth = widths.reduce((sum, w) => sum + w, 0);
  const hasLongToken = maxWordLens.some((len) => len > 20);
  const shouldScroll = colCount > 2 || hasLongToken || totalWidth > 268;

  const totalChars = maxLineLens.reduce((sum, len) => sum + Math.max(8, Math.min(32, len)), 0) || 1;
  const flexes = maxLineLens.map((len) => Math.max(0.32, Math.min(32, Math.max(8, len)) / totalChars));

  return { shouldScroll, widths, flexes };
}

function MarkdownTable({
  headers,
  rows,
  alignments,
  colors: c,
}: {
  headers: string[];
  rows: string[][];
  alignments: TableAlignment[];
  colors: ThemeColors;
}) {
  const layout = useMemo(() => computeTableLayout(headers, rows), [headers, rows]);
  const borderColor = c.inputBorder || c.border;

  const colStyle = (colIdx: number): ViewStyle =>
    layout.shouldScroll
      ? { width: layout.widths[colIdx] }
      : { flex: layout.flexes[colIdx], minWidth: 0 };

  const tableContent = (
    <View style={[styles.tableBox, { backgroundColor: c.card, borderColor }]}>
      <View
        style={[
          styles.tableRow,
          styles.tableHeaderRow,
          { backgroundColor: c.fillStrong, borderBottomColor: borderColor },
        ]}
      >
        {headers.map((header, colIdx) => (
          <View
            key={`th-${colIdx}`}
            style={[
              styles.tableCell,
              colStyle(colIdx),
              colIdx < headers.length - 1 && {
                borderRightWidth: StyleSheet.hairlineWidth,
                borderRightColor: borderColor,
              },
            ]}
          >
            <InlineFormattedText
              text={header}
              colors={c}
              boldDefault
              fontSize={11.5}
              align={alignments[colIdx] || 'left'}
              allowSoftWrap={!layout.shouldScroll}
              selectable
            />
          </View>
        ))}
      </View>

      {rows.map((row, rowIdx) => (
        <View
          key={`tr-${rowIdx}`}
          style={[
            styles.tableRow,
            rowIdx % 2 === 1 && { backgroundColor: c.fillSubtle },
            rowIdx < rows.length - 1 && {
              borderBottomWidth: StyleSheet.hairlineWidth,
              borderBottomColor: borderColor,
            },
          ]}
        >
          {row.map((cell, colIdx) => (
            <View
              key={`td-${rowIdx}-${colIdx}`}
              style={[
                styles.tableCell,
                colStyle(colIdx),
                colIdx < headers.length - 1 && {
                  borderRightWidth: StyleSheet.hairlineWidth,
                  borderRightColor: borderColor,
                },
              ]}
            >
              <InlineFormattedText
                text={cell}
                colors={c}
                fontSize={11.5}
                align={alignments[colIdx] || 'left'}
                allowSoftWrap={!layout.shouldScroll}
                selectable
              />
            </View>
          ))}
        </View>
      ))}
    </View>
  );

  if (layout.shouldScroll) {
    return (
      <View style={styles.tableScrollWrap}>
        <ScrollView
          horizontal
          nestedScrollEnabled
          showsHorizontalScrollIndicator
          contentContainerStyle={styles.tableScrollContent}
        >
          {tableContent}
        </ScrollView>
        <View style={styles.scrollHintRow}>
          <Ionicons name="swap-horizontal-outline" size={11} color={c.textMuted} />
          <Text style={[styles.scrollHintText, { color: c.textMuted }]}>
            Swipe table to view full values
          </Text>
        </View>
      </View>
    );
  }

  return tableContent;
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
    <View style={[styles.codeBlockBox, { backgroundColor: c.fillSubtle, borderColor }]}>
      {language ? (
        <View style={[styles.codeBlockHeader, { backgroundColor: c.fillStrong, borderBottomColor: borderColor }]}>
          <Text style={[styles.codeBlockLang, { color: c.textMuted }]}>{language.toUpperCase()}</Text>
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
            backgroundColor: c.fillSubtle,
            borderLeftColor: meta.color,
            borderColor: c.inputBorder || c.border,
          },
        ]}
      >
        <View style={styles.alertHeader}>
          <Ionicons name={meta.icon} size={13} color={meta.color} />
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
          backgroundColor: c.fillSubtle,
          borderLeftColor: c.primary,
          borderColor: c.border,
        },
      ]}
    >
      <InlineFormattedText text={block.text} colors={c} fontSize={12} />
    </View>
  );
}

function ReleaseBlockView({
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
    const headingFontSize = level === 1 ? 15 : level === 2 ? 13.5 : level === 3 ? 12.5 : 12;

    return (
      <View
        style={[
          styles.headingRow,
          index > 0 && (isTopHeading ? styles.headingSpacing : styles.subheadingSpacing),
          isTopHeading && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.inputBorder || c.border, paddingBottom: 6 },
        ]}
      >
        {isTopHeading ? (
          <View style={[styles.headingIconWrap, { backgroundColor: c.primary + '1F' }]}>
            <Ionicons name={block.icon || 'cube-outline'} size={14} color={c.primary} />
          </View>
        ) : (
          <View style={[styles.subheadingAccentBar, { backgroundColor: c.primary }]} />
        )}
        <View style={styles.bulletBody}>
          <InlineFormattedText
            text={block.text}
            colors={c}
            boldDefault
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
        activeOpacity={0.75}
        onPress={() => block.url && openExternalUrl(block.url)}
        style={[
          styles.changelogLinkBtn,
          {
            backgroundColor: c.card,
            borderColor: c.borderAccent || c.border,
          },
        ]}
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

/**
 * Renders GFM release notes inside a themed, scrollable card container.
 */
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
        <View style={[styles.emptyContainer, { borderColor: c.inputBorder || c.border }, style]}>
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
          {
            backgroundColor: c.bg,
            borderColor: c.inputBorder || c.border,
          },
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

const styles = StyleSheet.create({
  container: {
    borderWidth: 1,
    borderRadius: 14,
    overflow: 'hidden',
    marginVertical: 10,
    flexShrink: 1,
  },
  scrollView: {
    flexShrink: 1,
  },
  scrollContent: {
    padding: 14,
    gap: 8,
  },
  compactScroll: {
    padding: 10,
    gap: 6,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 6,
  },
  headingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 2,
  },
  headingSpacing: {
    marginTop: 10,
  },
  subheadingSpacing: {
    marginTop: 6,
  },
  headingIconWrap: {
    width: 24,
    height: 24,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subheadingAccentBar: {
    width: 3,
    height: 14,
    borderRadius: 2,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingVertical: 1.5,
  },
  bulletDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    marginTop: 7,
  },
  taskIcon: {
    marginTop: 2,
  },
  orderedIndex: {
    fontSize: 12.5,
    fontWeight: '700',
    minWidth: 18,
    lineHeight: 18,
    fontVariant: ['tabular-nums'],
  },
  bulletBody: {
    flex: 1,
    minWidth: 0,
  },
  inlineText: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  boldText: {
    fontWeight: '700',
  },
  italicText: {
    fontStyle: 'italic',
  },
  strikeText: {
    textDecorationLine: 'line-through',
  },
  inlineLink: {
    textDecorationLine: 'underline',
    fontWeight: '600',
  },
  codeSpan: {
    fontSize: 11.5,
    fontFamily: 'IBMPlexMono_500Medium',
  },
  prBadge: {
    fontWeight: '700',
    fontSize: 12,
  },
  mentionBadge: {
    fontWeight: '600',
    fontSize: 12,
  },
  blockquoteBox: {
    borderWidth: StyleSheet.hairlineWidth,
    borderLeftWidth: 3,
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    gap: 4,
  },
  alertHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  alertLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  codeBlockBox: {
    borderWidth: 1,
    borderRadius: 10,
    overflow: 'hidden',
    marginVertical: 2,
  },
  codeBlockHeader: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  codeBlockLang: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  codeBlockText: {
    fontSize: 11,
    lineHeight: 16,
    fontFamily: 'IBMPlexMono_400Regular',
    padding: 10,
  },
  tableScrollWrap: {
    gap: 4,
    marginVertical: 2,
  },
  tableScrollContent: {
    paddingRight: 2,
  },
  scrollHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
    opacity: 0.85,
  },
  scrollHintText: {
    fontSize: 10,
  },
  tableBox: {
    borderWidth: 1,
    borderRadius: 10,
    overflow: 'hidden',
    marginVertical: 2,
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  tableHeaderRow: {
    borderBottomWidth: 1,
  },
  tableCell: {
    paddingVertical: 7,
    paddingHorizontal: 9,
    justifyContent: 'center',
  },
  paragraphRow: {
    paddingVertical: 1.5,
  },
  changelogLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    marginTop: 6,
  },
  changelogLinkText: {
    fontSize: 12,
    fontWeight: '700',
  },
  emptyContainer: {
    padding: 16,
    borderWidth: 1,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    fontSize: 12,
  },
});

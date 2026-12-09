/**
 * @file FormattedReleaseNotes.tsx
 * @description Structured release notes and changelog viewer supporting GitHub Flavored Markdown:
 * headings, GFM tables, bullet/numbered lists, horizontal dividers, bold/italic/code spans,
 * Markdown links, #PR references, @mentions, and compare links.
 */

import React, { memo } from 'react';
import {
  View,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  Linking,
  StyleProp,
  ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from './ThemedText';
import { ThemeColors } from '../constants/theme';
import { softWrapLongWords } from '../services/appUpdate';

export interface FormattedReleaseNotesProps {
  rawNotes: string;
  colors: ThemeColors;
  maxHeight?: number;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}

export type TableAlignment = 'left' | 'center' | 'right';

export interface ParsedBlock {
  type: 'heading' | 'bullet' | 'ordered' | 'table' | 'divider' | 'paragraph' | 'changelog-link';
  text: string;
  level?: number;
  icon?: keyof typeof Ionicons.glyphMap;
  url?: string;
  index?: string;
  headers?: string[];
  rows?: string[][];
  alignments?: TableAlignment[];
}

function splitTableCells(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

function isTableRow(line: string): boolean {
  const t = line.trim();
  return t.startsWith('|') && t.indexOf('|', 1) !== -1;
}

function isTableSeparator(line: string): boolean {
  if (!isTableRow(line)) return false;
  const cells = splitTableCells(line);
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function parseTableAlignments(line: string): TableAlignment[] {
  return splitTableCells(line).map((c) => {
    if (c.startsWith(':') && c.endsWith(':')) return 'center';
    if (c.endsWith(':')) return 'right';
    return 'left';
  });
}

/**
 * Parses raw Markdown release notes into structured presentation blocks.
 */
export function parseReleaseNotes(notes: string): ParsedBlock[] {
  if (!notes || !notes.trim()) return [];

  const lines = notes.split(/\r?\n/);
  const blocks: ParsedBlock[] = [];

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;

    // 1. Horizontal rule: --- / *** / ___
    if (/^([-*_])\1{2,}$/.test(trimmed)) {
      blocks.push({ type: 'divider', text: '' });
      continue;
    }

    // 2. GFM Markdown table: header row followed by | :--- | :--- | separator row
    if (i + 1 < lines.length && isTableRow(trimmed) && isTableSeparator(lines[i + 1])) {
      const headers = splitTableCells(trimmed);
      const alignments = parseTableAlignments(lines[i + 1]);
      const rows: string[][] = [];
      let j = i + 2;
      while (j < lines.length && isTableRow(lines[j])) {
        const rawCells = splitTableCells(lines[j]);
        const normalized = headers.map((_, colIdx) => rawCells[colIdx] ?? '');
        rows.push(normalized);
        j++;
      }
      blocks.push({
        type: 'table',
        text: '',
        headers,
        rows,
        alignments,
      });
      i = j - 1;
      continue;
    }

    // 3. Heading check: # .. #### Heading
    const headingMatch = trimmed.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      const headingText = headingMatch[1].replace(/[*_`]/g, '').trim();
      const lower = headingText.toLowerCase();

      let icon: keyof typeof Ionicons.glyphMap = 'cube-outline';
      if (lower.includes('changed') || lower.includes('new') || lower.includes('feature')) {
        icon = 'sparkles-outline';
      } else if (lower.includes('fix') || lower.includes('bug')) {
        icon = 'shield-checkmark-outline';
      } else if (lower.includes('perf') || lower.includes('speed') || lower.includes('improv')) {
        icon = 'flash-outline';
      } else if (lower.includes('doc') || lower.includes('guide')) {
        icon = 'document-text-outline';
      } else if (lower.includes('summary') || lower.includes('artifact')) {
        icon = 'layers-outline';
      } else if (lower.includes('install')) {
        icon = 'download-outline';
      }

      blocks.push({
        type: 'heading',
        text: headingText,
        level: trimmed.startsWith('###') ? 3 : 2,
        icon,
      });
      continue;
    }

    // 4. Full changelog link: **Full Changelog**: https://... or [Full Changelog](https://...)
    const changelogMatch = trimmed.match(
      /(?:\*\*|\*|__|_)?(?:full changelog|compare)(?:\*\*|\*|__|_)?\s*[:：]?\s*(https?:\/\/[^\s)]+)/i
    );
    if (changelogMatch) {
      blocks.push({
        type: 'changelog-link',
        text: 'View Full Commit Changelog',
        url: changelogMatch[1],
      });
      continue;
    }

    // 5. Bullet points: * item or - item or + item
    const bulletMatch = trimmed.match(/^[-*+]\s+(.+)$/);
    if (bulletMatch) {
      blocks.push({
        type: 'bullet',
        text: bulletMatch[1].trim(),
      });
      continue;
    }

    // 6. Ordered list items: 1. item
    const orderedMatch = trimmed.match(/^(\d+)\.\s+(.+)$/);
    if (orderedMatch) {
      blocks.push({
        type: 'ordered',
        index: orderedMatch[1],
        text: orderedMatch[2].trim(),
      });
      continue;
    }

    // 7. Fallback: regular paragraph
    blocks.push({
      type: 'paragraph',
      text: trimmed,
    });
  }

  return blocks;
}

const INLINE_TOKEN_RE = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\[[^\]]+\]\([^)]+\)|#\d+|@[\w.-]+|\*[^*]+\*)/g;

/**
 * Renders inline text with bold/italic, code spans, tappable Markdown links, #PRs, and @mentions.
 */
function InlineFormattedText({
  text,
  colors: c,
  boldDefault = false,
  align = 'left',
}: {
  text: string;
  colors: ThemeColors;
  boldDefault?: boolean;
  align?: TableAlignment;
}) {
  const parts = text.split(INLINE_TOKEN_RE);

  return (
    <Text
      style={[
        styles.inlineText,
        { color: c.text, textAlign: align },
        boldDefault && styles.boldText,
      ]}
    >
      {parts.map((part, index) => {
        if (!part) return null;

        // Bold: **text** or __text__
        if (
          ((part.startsWith('**') && part.endsWith('**')) ||
            (part.startsWith('__') && part.endsWith('__'))) &&
          part.length > 4
        ) {
          return (
            <Text key={index} style={[styles.boldText, { color: c.text }]}>
              {softWrapLongWords(part.slice(2, -2))}
            </Text>
          );
        }

        // Italic: *text*
        if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
          return (
            <Text key={index} style={[styles.italicText, { color: c.text }]}>
              {softWrapLongWords(part.slice(1, -1))}
            </Text>
          );
        }

        // Markdown link: [label](url)
        const linkMatch = part.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/i);
        if (linkMatch) {
          const [, label, href] = linkMatch;
          return (
            <Text
              key={index}
              onPress={() => Linking.openURL(href).catch(() => {})}
              style={[styles.inlineLink, { color: c.primary }]}
            >
              {label}
            </Text>
          );
        }

        // Code snippet: `code`
        if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
          const code = part.slice(1, -1);
          return (
            <Text
              key={index}
              style={[
                styles.codeSpan,
                {
                  backgroundColor: c.inputBg,
                  color: c.accent,
                  borderColor: c.border,
                },
              ]}
            >
              {` ${code} `}
            </Text>
          );
        }

        // PR / Issue link: #123
        if (/^#\d+$/.test(part)) {
          return (
            <Text key={index} style={[styles.prBadge, { color: c.primary }]}>
              {part}
            </Text>
          );
        }

        // Contributor mention: @name
        if (/^@[\w.-]+$/.test(part)) {
          return (
            <Text key={index} style={[styles.mentionBadge, { color: c.primary }]}>
              {part}
            </Text>
          );
        }

        return (
          <Text key={index} style={[{ color: c.text }, boldDefault && styles.boldText]}>
            {softWrapLongWords(part)}
          </Text>
        );
      })}
    </Text>
  );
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
  const isWide = headers.length > 2;
  const colStyle = (colIdx: number): ViewStyle =>
    isWide
      ? { width: 132 }
      : { flex: colIdx === 0 ? 0.9 : 1.1, minWidth: 0 };

  const tableContent = (
    <View style={[styles.tableBox, { backgroundColor: c.card, borderColor: c.border }]}>
      <View style={[styles.tableRow, styles.tableHeaderRow, { backgroundColor: c.inputBg, borderBottomColor: c.border }]}>
        {headers.map((header, colIdx) => (
          <View
            key={`th-${colIdx}`}
            style={[
              styles.tableCell,
              colStyle(colIdx),
              colIdx < headers.length - 1 && { borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: c.border },
            ]}
          >
            <InlineFormattedText
              text={header}
              colors={c}
              boldDefault
              align={alignments[colIdx] || 'left'}
            />
          </View>
        ))}
      </View>
      {rows.map((row, rowIdx) => (
        <View
          key={`tr-${rowIdx}`}
          style={[
            styles.tableRow,
            rowIdx % 2 === 1 && { backgroundColor: c.inputBg },
            rowIdx < rows.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border },
          ]}
        >
          {row.map((cell, colIdx) => (
            <View
              key={`td-${rowIdx}-${colIdx}`}
              style={[
                styles.tableCell,
                colStyle(colIdx),
                colIdx < headers.length - 1 && { borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: c.border },
              ]}
            >
              <InlineFormattedText
                text={cell}
                colors={c}
                align={alignments[colIdx] || 'left'}
              />
            </View>
          ))}
        </View>
      ))}
    </View>
  );

  if (isWide) {
    return (
      <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator>
        {tableContent}
      </ScrollView>
    );
  }
  return tableContent;
}

export const FormattedReleaseNotes: React.FC<FormattedReleaseNotesProps> = memo(
  function FormattedReleaseNotes({
    rawNotes,
    colors: c,
    maxHeight = 220,
    compact = false,
    style,
  }) {
    const blocks = parseReleaseNotes(rawNotes);

    if (blocks.length === 0) {
      return (
        <View style={[styles.emptyContainer, { borderColor: c.border }, style]}>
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
            borderColor: c.border,
          },
          style,
        ]}
      >
        <ScrollView
          style={{ maxHeight }}
          contentContainerStyle={[styles.scrollContent, compact && styles.compactScroll]}
          nestedScrollEnabled
          persistentScrollbar
          showsVerticalScrollIndicator
          accessibilityLabel="Changelog and release notes"
        >
          {blocks.map((block, index) => {
            if (block.type === 'divider') {
              return <View key={`div-${index}`} style={[styles.divider, { backgroundColor: c.border }]} />;
            }

            if (block.type === 'table' && block.headers) {
              return (
                <MarkdownTable
                  key={`tbl-${index}`}
                  headers={block.headers}
                  rows={block.rows || []}
                  alignments={block.alignments || []}
                  colors={c}
                />
              );
            }

            if (block.type === 'heading') {
              return (
                <View
                  key={`heading-${index}`}
                  style={[
                    styles.headingRow,
                    index > 0 && styles.headingSpacing,
                    { borderBottomColor: c.border },
                  ]}
                >
                  <View style={[styles.headingIconWrap, { backgroundColor: c.primary + '18' }]}>
                    <Ionicons name={block.icon || 'cube-outline'} size={14} color={c.primary} />
                  </View>
                  <Text
                    style={[
                      styles.headingText,
                      block.level === 3 && styles.subheadingText,
                      { color: c.text },
                    ]}
                  >
                    {block.text}
                  </Text>
                </View>
              );
            }

            if (block.type === 'bullet') {
              return (
                <View key={`bullet-${index}`} style={styles.bulletRow}>
                  <View style={[styles.bulletDot, { backgroundColor: c.primary }]} />
                  <View style={styles.bulletBody}>
                    <InlineFormattedText text={block.text} colors={c} />
                  </View>
                </View>
              );
            }

            if (block.type === 'ordered') {
              return (
                <View key={`ordered-${index}`} style={styles.bulletRow}>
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
                  key={`link-${index}`}
                  activeOpacity={0.75}
                  onPress={() => block.url && Linking.openURL(block.url).catch(() => {})}
                  style={[
                    styles.changelogLinkBtn,
                    {
                      backgroundColor: c.card,
                      borderColor: c.borderAccent || c.border,
                    },
                  ]}
                >
                  <Ionicons name="git-compare-outline" size={15} color={c.primary} />
                  <Text style={[styles.changelogLinkText, { color: c.primary }]}>
                    {block.text}
                  </Text>
                  <Ionicons name="open-outline" size={13} color={c.textMuted} />
                </TouchableOpacity>
              );
            }

            return (
              <View key={`p-${index}`} style={styles.paragraphRow}>
                <InlineFormattedText text={block.text} colors={c} />
              </View>
            );
          })}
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
    paddingBottom: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginBottom: 4,
  },
  headingSpacing: {
    marginTop: 8,
  },
  headingIconWrap: {
    width: 24,
    height: 24,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headingText: {
    fontSize: 13.5,
    fontWeight: '700',
    letterSpacing: 0.2,
    flex: 1,
  },
  subheadingText: {
    fontSize: 12.5,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingVertical: 2,
  },
  bulletDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    marginTop: 7,
  },
  orderedIndex: {
    fontSize: 12.5,
    fontWeight: '700',
    minWidth: 16,
    lineHeight: 18,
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
  inlineLink: {
    textDecorationLine: 'underline',
    fontWeight: '600',
  },
  codeSpan: {
    fontSize: 11.5,
    borderRadius: 4,
    borderWidth: StyleSheet.hairlineWidth,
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
  tableBox: {
    borderWidth: 1,
    borderRadius: 10,
    overflow: 'hidden',
    marginVertical: 4,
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
    paddingVertical: 2,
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
    marginTop: 8,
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

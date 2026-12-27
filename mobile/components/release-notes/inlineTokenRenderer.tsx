/**
 * @file inlineTokenRenderer.tsx
 * @description Recursive GFM inline token renderer and safe external URL opener for MarkdownInlineText (SRP).
 */
import React from 'react';
import { Linking } from 'react-native';
import { ThemedText as Text } from '../primitives/ThemedText';
import { ThemeColors } from '../../constants/theme';
import { softWrapLongWords } from '../../services/appUpdate';
import { InlineToken, isSafeUrl } from '../../utils/markdownParser';
import { styles } from './releaseNotesStyles';

export interface InheritedTextStyle {
  bold: boolean;
  italic: boolean;
  strike: boolean;
}

export const DEFAULT_INHERITED: InheritedTextStyle = { bold: false, italic: false, strike: false };

/** Opens a validated external URL via React Native Linking. */
export function openExternalUrl(url: string): void {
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

function renderStyledContainer(
  key: string,
  children: InlineToken[],
  c: ThemeColors,
  codeTextColor: string,
  nextInherited: InheritedTextStyle,
  color: string,
  allowSoftWrap: boolean
): React.ReactNode {
  return (
    <Text key={key} style={[...renderTextDecorations(nextInherited), { color }]}>
      {renderInlineTokens(children, c, codeTextColor, nextInherited, allowSoftWrap, key)}
    </Text>
  );
}

/** Recursively renders parsed inline GFM tokens into nested React Native Text elements. */
export function renderInlineTokens(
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
        return renderStyledContainer(key, token.children, c, codeTextColor, { ...inherited, bold: true }, c.text, allowSoftWrap);
      case 'italic':
        return renderStyledContainer(key, token.children, c, codeTextColor, { ...inherited, italic: true }, c.text, allowSoftWrap);
      case 'bold-italic':
        return renderStyledContainer(key, token.children, c, codeTextColor, { ...inherited, bold: true, italic: true }, c.text, allowSoftWrap);
      case 'strike':
        return renderStyledContainer(key, token.children, c, codeTextColor, { ...inherited, strike: true }, c.textMuted, allowSoftWrap);

      case 'code': {
        const displayCode = allowSoftWrap ? softWrapLongWords(token.value, 28) : token.value;
        return (
          <Text
            key={key}
            style={[styles.codeSpan, { backgroundColor: c.fillStrong, color: codeTextColor }]}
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
            style={[styles.inlineLink, ...renderTextDecorations(inherited), { color: c.primary }]}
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
            style={[styles.inlineLink, ...renderTextDecorations(inherited), { color: c.primary }]}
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
            style={[styles.inlineLink, ...renderTextDecorations(inherited), { color: c.primary }]}
          >
            {`[${token.alt}]`}
          </Text>
        );

      case 'pr':
      case 'mention':
        return (
          <Text
            key={key}
            style={[
              token.type === 'pr' ? styles.prBadge : styles.mentionBadge,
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
          <Text key={key} style={[...renderTextDecorations(inherited), { color: c.text }]}>
            {allowSoftWrap ? softWrapLongWords(token.value, 28) : token.value}
          </Text>
        );
    }
  });
}

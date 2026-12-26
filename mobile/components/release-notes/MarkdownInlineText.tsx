/**
 * @file MarkdownInlineText.tsx
 * @description Inline GFM token renderer and safe external URL opener for FormattedReleaseNotes (SRP).
 */
import React, { useMemo } from 'react';
import { Linking } from 'react-native';
import { ThemedText as Text } from '../ThemedText';
import { ThemeColors, ensureColorContrast } from '../../constants/theme';
import { softWrapLongWords } from '../../services/appUpdate';
import {
  InlineToken,
  isSafeUrl,
  TableAlignment,
  parseInlineTokens,
} from '../../utils/markdownParser';
import { styles } from './releaseNotesStyles';

interface InheritedTextStyle {
  bold: boolean;
  italic: boolean;
  strike: boolean;
}

const DEFAULT_INHERITED: InheritedTextStyle = { bold: false, italic: false, strike: false };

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

/** Renders parsed inline GFM tokens (bold, italic, strike, code, links, PR badges, mentions). */
export function InlineFormattedText({
  text,
  colors: c,
  boldDefault = false,
  displayFont = false,
  align = 'left',
  allowSoftWrap = true,
  selectable = false,
  fontSize,
}: {
  text: string;
  colors: ThemeColors;
  boldDefault?: boolean;
  displayFont?: boolean;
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
      display={displayFont}
      selectable={selectable}
      style={[
        styles.inlineText,
        { color: c.text, textAlign: align },
        fontSize !== undefined && { fontSize, lineHeight: Math.round(fontSize * 1.42) },
        boldDefault && !displayFont && styles.boldText,
      ]}
    >
      {renderInlineTokens(tokens, c, codeTextColor, inherited, allowSoftWrap, 'in')}
    </Text>
  );
}

/**
 * @file MarkdownInlineText.tsx
 * @description Inline GFM text component for FormattedReleaseNotes (delegates token rendering to inlineTokenRenderer).
 */
import React, { useMemo } from 'react';
import { ThemedText as Text } from '../primitives/ThemedText';
import { ThemeColors, ensureColorContrast } from '../../constants/theme';
import { TableAlignment, parseInlineTokens } from '../../utils/markdownParser';
import { styles } from './releaseNotesStyles';
import {
  DEFAULT_INHERITED,
  InheritedTextStyle,
  openExternalUrl,
  renderInlineTokens,
} from './inlineTokenRenderer';

export { openExternalUrl };

export interface InlineFormattedTextProps {
  text: string;
  colors: ThemeColors;
  boldDefault?: boolean;
  displayFont?: boolean;
  align?: TableAlignment;
  allowSoftWrap?: boolean;
  selectable?: boolean;
  fontSize?: number;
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
}: InlineFormattedTextProps) {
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

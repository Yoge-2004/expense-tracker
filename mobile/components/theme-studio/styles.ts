/**
 * @file styles.ts
 * @description Composed StyleSheet definitions for ThemeStudioModal and its extracted tab views.
 */
import { StyleSheet } from 'react-native';
import { themeStudioLayoutStyles } from './layoutStyles';
import { themeStudioEditorStyles } from './editorStyles';

export const themeStudioStyles = StyleSheet.create({
  ...themeStudioLayoutStyles,
  ...themeStudioEditorStyles,
});

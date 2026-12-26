/**
 * @file loansStyles.ts
 * @description Composes modular Loans & Friend Adjustments stylesheet partials
 * while preserving a single stable export surface for all consumers (OCP).
 */

import { StyleSheet } from 'react-native';
import { loansCardStyles } from './loansCardStyles';
import { loansModalStyles } from './loansModalStyles';
import { loansPickerStyles } from './loansPickerStyles';

export const loansStyles = StyleSheet.create({
  ...loansCardStyles,
  ...loansModalStyles,
  ...loansPickerStyles,
});

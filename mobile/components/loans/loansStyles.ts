/**
 * @file loansStyles.ts
 * @description Composes modular Loans & Friend Adjustments stylesheet partials
 * while preserving a single stable export surface for all consumers (OCP).
 */

import { StyleSheet } from 'react-native';
import { loansCardStyles } from './loansCardStyles';
import { loansModalStyles } from './modals/loansModalStyles';
import { loansPickerStyles } from './modals/loansPickerStyles';

export const loansStyles = StyleSheet.create({
  ...loansCardStyles,
  ...loansModalStyles,
  ...loansPickerStyles,
});

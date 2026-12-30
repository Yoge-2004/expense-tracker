/**
 * @file index.ts
 * @description Barrel exports for the standardized ExpenseTracker UI kit.
 */

export { AppCard, type AppCardProps } from './AppCard';
export { AppButton, type AppButtonProps } from './AppButton';
export { AppChip, type AppChipProps } from './AppChip';
export { AppInput, type AppInputProps } from './AppInput';
export { AppTooltip, type AppTooltipProps } from './AppTooltip';
export { GlobalTooltipOverlay } from './GlobalTooltipOverlay';
export { DesktopContextMenu, type DesktopContextMenuProps, type ContextMenuItem } from './DesktopContextMenu';
export { CategoryIcon, type CategoryIconProps } from './CategoryIcon';
export { ModalHeader, type ModalHeaderProps } from './ModalHeader';
export { SectionHeader, type SectionHeaderProps } from './SectionHeader';
export {
  SignaturePulseMark,
  SyncStatusRibbon,
  DashboardSkeleton,
  AnimatedCurrencyText,
  type SignaturePulseMarkProps,
  type SyncStatusRibbonProps,
  type DashboardSkeletonProps,
  type AnimatedCurrencyTextProps,
} from './motion/SignatureLoader';
export {
  LuxurySwitch,
  PressScale,
  AnimatedSheetModal,
  UI_EASE_OUT,
  SHEET_SPRING,
  TOGGLE_SPRING,
  PRESS_SPRING,
  type LuxurySwitchProps,
  type PressScaleProps,
  type AnimatedSheetModalProps,
} from './motion/MotionPrimitives';

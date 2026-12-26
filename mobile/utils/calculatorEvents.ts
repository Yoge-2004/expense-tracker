/**
 * @module utils/calculatorEvents
 * @description Lightweight `DeviceEventEmitter` bridge (`OPEN_CALCULATOR_EVENT`,
 * `openQuickCalculator`) allowing any screen or header action to summon the floating
 * financial calculator overlay without prop drilling.
 *
 * @example
 * ```ts
 * import { openQuickCalculator } from '../utils/calculatorEvents';
 * openQuickCalculator();
 * ```
 */
import { DeviceEventEmitter } from 'react-native';

export const OPEN_CALCULATOR_EVENT = 'OPEN_QUICK_CALCULATOR';

export function openQuickCalculator(): void {
  DeviceEventEmitter.emit(OPEN_CALCULATOR_EVENT);
}

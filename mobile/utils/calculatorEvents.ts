import { DeviceEventEmitter } from 'react-native';

export const OPEN_CALCULATOR_EVENT = 'OPEN_QUICK_CALCULATOR';

export function openQuickCalculator(): void {
  DeviceEventEmitter.emit(OPEN_CALCULATOR_EVENT);
}

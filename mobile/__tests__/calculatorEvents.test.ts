/**
 * @file calculatorEvents.test.ts
 * @description Unit tests for the lightweight DeviceEventEmitter bridge that opens
 * the floating quick calculator overlay.
 */

jest.mock('react-native', () => ({
  DeviceEventEmitter: { emit: jest.fn() },
}));

import { DeviceEventEmitter } from 'react-native';
import { OPEN_CALCULATOR_EVENT, openQuickCalculator } from '../utils/calculatorEvents';

const mockEmitter = DeviceEventEmitter as unknown as { emit: jest.Mock };

describe('calculatorEvents', () => {
  it('emits OPEN_CALCULATOR_EVENT via DeviceEventEmitter', () => {
    openQuickCalculator();
    expect(mockEmitter.emit).toHaveBeenCalledTimes(1);
    expect(mockEmitter.emit).toHaveBeenCalledWith(OPEN_CALCULATOR_EVENT);
  });
});

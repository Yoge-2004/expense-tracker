/**
 * @file motionConstants.ts
 * @description Shared Reanimated easing curves and spring physics constants for UI motion primitives.
 */

import { Easing } from 'react-native-reanimated';
import { SPRING } from '../../../constants/motion';

export const UI_EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
export const UI_EASE_IN = Easing.bezier(0.4, 0, 1, 1);
export const SHEET_SPRING = { stiffness: 260, damping: 28, mass: 0.95 };
export const TOGGLE_SPRING = { stiffness: 320, damping: 24, mass: 0.9 };
export const PRESS_SPRING = SPRING.snap;

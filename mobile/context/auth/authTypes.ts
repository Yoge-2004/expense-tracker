/**
 * @file authTypes.ts
 * @description Shared TypeScript contracts for AuthContext and auth action hooks.
 */

import { BackgroundAssetConfig } from '../theme/PreferencesContext';
import { ThemeColors, FontTokens } from '../../constants/theme';

export interface AuthResponse {
  token?: string;
  userId?: string | number;
  name?: string;
  profilePictureUrl?: string | null;
  currency?: string;
}

export interface AuthStateContextType {
  isLoading: boolean;
  token: string | null;
  userId: string | null;
  userName: string | null;
  profilePicture: string | null;
  updateUserName: (name: string) => Promise<void>;
  updateUserProfile: (params: { name?: string; profilePictureUrl?: string }) => Promise<void>;
  refreshUserProfile: (targetUserId?: string) => Promise<void>;
  login: (email: string, password: string, rememberMe?: boolean) => Promise<void>;
  loginWithGoogle: (idToken: string, rememberMe?: boolean) => Promise<void>;
  sendSignupOtp: (email: string, name: string) => Promise<void>;
  register: (
    name: string,
    username: string,
    email: string,
    password: string,
    otp: string,
    currency?: string,
    securityPin?: string
  ) => Promise<void>;
  logout: () => Promise<void>;
  isBiometricsAvailable: boolean;
  isBiometricEnabled: boolean;
  biometricLabel?: string;
  biometricIcon?: 'scan-outline' | 'finger-print-outline';
  loginWithBiometrics: () => Promise<boolean>;
  toggleBiometrics: (enabled: boolean) => Promise<boolean>;
}

export interface AuthContextType extends AuthStateContextType {
  currency: string;
  theme: 'dark' | 'light';
  toggleTheme: () => Promise<void>;
  updateCurrency: (currency: string) => Promise<void>;
  isStealthMode: boolean;
  toggleStealthMode: () => Promise<void>;
  themeColors: ThemeColors;
  activeFonts: FontTokens;
  backgroundAsset: BackgroundAssetConfig;
}

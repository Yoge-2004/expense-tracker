/**
 * @file loginStyles.ts
 * @description Stylesheet for the monochrome utility sign-in screen.
 */

import { StyleSheet } from 'react-native';
import { radius, spacing } from '../../../constants/theme';

export const loginStyles = StyleSheet.create({
  container: {
    flex: 1,
    overflow: 'hidden',
  },
  topChrome: {
    position: 'absolute',
    right: spacing.xl,
    zIndex: 10,
  },
  scrollContainer: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
  },
  column: {
    width: '100%',
    maxWidth: 400,
    alignSelf: 'center',
  },
  headerBlock: {
    marginBottom: spacing.xxl,
    gap: 6,
  },
  mark: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  title: {
    fontSize: 32,
    letterSpacing: -0.9,
    lineHeight: 38,
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 21,
  },
  ssoStack: {
    gap: 10,
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    height: 48,
    borderRadius: radius.pill,
    borderWidth: 0,
  },
  secondaryBtnText: {
    fontSize: 15,
    fontWeight: '600',
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginVertical: spacing.xl,
  },
  dividerLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
  },
  dividerText: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  formStack: {
    gap: spacing.lg,
  },
  fieldGroup: {
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
  },
  input: {
    height: 48,
    borderRadius: radius.md,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    fontSize: 15.5,
    fontWeight: '500',
  },
  passwordWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 48,
    borderRadius: radius.md,
    borderWidth: 1.5,
    paddingLeft: 14,
    paddingRight: 4,
  },
  passwordInput: {
    flex: 1,
    fontSize: 15.5,
    fontWeight: '500',
    height: '100%',
  },
  eyeBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorText: {
    fontSize: 13,
    fontWeight: '500',
    marginTop: -4,
  },
  rememberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 36,
    marginTop: -4,
  },
  rememberText: {
    fontSize: 13.5,
    fontWeight: '500',
  },
  primaryBtn: {
    height: 52,
    borderRadius: radius.pill,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 2,
  },
  primaryBtnText: {
    fontSize: 15.5,
    fontWeight: '700',
  },
  footerLinks: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginTop: spacing.xxl,
    minHeight: 40,
  },
  linkMuted: {
    fontSize: 14,
    fontWeight: '500',
  },
  dotSep: {
    fontSize: 14,
  },
  linkStrong: {
    fontSize: 14,
    fontWeight: '600',
  },
  backupLink: {
    alignSelf: 'center',
    marginTop: spacing.sm,
    paddingVertical: spacing.xs,
  },
});

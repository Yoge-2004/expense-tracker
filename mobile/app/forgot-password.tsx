/**
 * @file forgot-password.tsx
 * @description Open editorial password recovery screen matching Login/Register.
 */

import React, { useState, useEffect } from "react";
import {
  StyleSheet,
  View,
  Pressable,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from "react-native";
import { ThemedTextInput as TextInput, ThemedText as Text } from '../components/ThemedText';
import { useAuth } from "../context/AuthContext";
import { useAlert } from "../context/AlertContext";
import { apiRequest, ApiError } from "../services/api";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Colors, ensureColorContrast, hitSlop, radius, spacing } from "../constants/theme";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { AmbientAura } from "../components/AmbientAura";
import { ThemeToggleBtn } from "../components/ThemeToggleBtn";
import { readPinWithFingerprint, savedPinEmail } from "../utils/pinVault";

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email);
}

export default function ForgotPasswordScreen() {
  const { theme, themeColors } = useAuth();
  const { showAlert } = useAlert();
  const router = useRouter();
  const c = themeColors || Colors[theme];
  const primaryInk = ensureColorContrast(c.primary, c.bg, 5.2);
  const linkInk = ensureColorContrast(c.highlight, c.bg, 4.8);
  const insets = useSafeAreaInsets();

  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [hasSecurityPin, setHasSecurityPin] = useState(false);
  const [isEmailVerificationEnabled, setIsEmailVerificationEnabled] = useState(false);
  const [step, setStep] = useState<"request" | "verify">("request");
  const [savedEmail, setSavedEmail] = useState<string | null>(null);
  const [focusedField, setFocusedField] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void savedPinEmail().then((saved) => {
      if (active) setSavedEmail(saved);
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  const fingerprintReady =
    step === "verify" && hasSecurityPin && !!savedEmail && savedEmail === email.trim().toLowerCase();

  const handleInitiateRecovery = async () => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !isValidEmail(trimmedEmail)) {
      showAlert("Invalid Email", "Please enter your registered email address.");
      return;
    }

    setIsLoading(true);
    try {
      const res = await apiRequest<{ hasSecurityPin?: boolean; emailVerificationEnabled?: boolean }>(
        "/auth/forgot-password",
        {
          method: "POST",
          body: JSON.stringify({ email: trimmedEmail }),
        }
      );

      const pinConfigured = !!res?.hasSecurityPin;
      const emailEnabled = !!res?.emailVerificationEnabled;
      setHasSecurityPin(pinConfigured);
      setIsEmailVerificationEnabled(emailEnabled);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});

      if (pinConfigured) {
        showAlert("Security PIN Verification", "Enter your 6-digit Security PIN to continue.", [{ text: "Continue", onPress: () => setStep("verify") }], "info");
      } else if (emailEnabled) {
        showAlert("Verification Code Sent", `A 6-digit code has been sent to ${trimmedEmail}.`, [{ text: "Enter Code", onPress: () => setStep("verify") }], "success");
      } else {
        showAlert("Security PIN Required", "No 6-digit Security PIN was found and email service is inactive. Please contact support.", undefined, "error");
        return;
      }
      setStep("verify");
    } catch (e: unknown) {
      const msg = e instanceof ApiError ? e.message : "Could not process password recovery.";
      showAlert("Request Failed", msg, undefined, "error");
    } finally {
      setIsLoading(false);
    }
  };

  const handleFingerprintReset = async () => {
    if (!newPassword || newPassword.length < 6) {
      showAlert("Weak Password", "Choose a new password of at least 6 characters first.");
      return;
    }
    if (newPassword !== confirmPassword) {
      showAlert("Password Mismatch", "New password and confirmation password do not match.");
      return;
    }
    const pin = await readPinWithFingerprint();
    if (!pin) {
      showAlert("Fingerprint not confirmed", "Enter your Security PIN instead.", undefined, "warning");
      return;
    }
    setCode(pin);
    await handleResetPassword(pin);
  };

  const handleResetPassword = async (codeOverride?: unknown) => {
    const trimmedEmail = email.trim();
    const trimmedCode = (typeof codeOverride === "string" ? codeOverride : code).trim();

    if (!trimmedEmail) {
      showAlert("Missing Email", "Please enter your account email address.");
      return;
    }
    if (!trimmedCode || !/^[0-9]{6}$/.test(trimmedCode)) {
      showAlert("Invalid Code / PIN", hasSecurityPin ? "Enter your 6-digit Security PIN." : "Enter the 6-digit verification code.");
      return;
    }
    if (!newPassword || newPassword.length < 6) {
      showAlert("Weak Password", "Password must be at least 6 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      showAlert("Password Mismatch", "Passwords do not match.");
      return;
    }

    setIsLoading(true);
    try {
      await apiRequest("/auth/reset-password", {
        method: "PUT",
        body: JSON.stringify({
          email: trimmedEmail,
          securityPin: trimmedCode,
          otp: trimmedCode,
          newPassword,
        }),
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      showAlert("Password Updated", "Your password has been reset. Please sign in.", [
        { text: "Sign In", onPress: () => router.replace("/login") },
      ], "success");
    } catch (e: unknown) {
      const msg = e instanceof ApiError ? e.message : "Password update failed. Please check your credentials.";
      showAlert("Reset Failed", msg, undefined, "error");
    } finally {
      setIsLoading(false);
    }
  };

  const underlineColor = (field: string) => (focusedField === field ? c.primary : c.border);

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      style={[styles.container, { backgroundColor: c.bg }]}
    >
      <AmbientAura />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingTop: Math.max(insets.top + 14, 24), paddingBottom: Math.max(insets.bottom + 24, 32) },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.inner}>
          <View style={styles.topBar}>
            <Pressable
              onPress={() => router.replace("/login")}
              hitSlop={hitSlop.md}
              accessibilityRole="button"
              accessibilityLabel="Back to Sign in"
              style={({ pressed }) => [
                styles.backCircle,
                { borderColor: c.border, backgroundColor: c.fillSubtle },
                pressed && { opacity: 0.7 },
              ]}
            >
              <Ionicons name="arrow-back" size={18} color={c.text} />
            </Pressable>
            <ThemeToggleBtn />
          </View>

          <View style={styles.stepRow}>
            <View style={[styles.stepDot, { backgroundColor: c.primary }]} />
            <View style={[styles.stepDot, { backgroundColor: step === "verify" ? c.primary : c.fillStrong }]} />
            <Text style={[styles.stepText, { color: c.textMuted }]}>
              Step {step === "request" ? "1" : "2"} of 2
            </Text>
          </View>

          <View style={styles.heroBlock}>
            <Text display style={[styles.title, { color: c.text }]}>
              {step === "request" ? "Reset\npassword." : "Choose a new\npassword."}
            </Text>
            <Text style={[styles.subtitle, { color: c.textMuted }]}>
              {step === "request"
                ? "Enter your account email to verify with your Security PIN or OTP."
                : hasSecurityPin
                  ? "Enter your 6-digit Security PIN below."
                  : "Enter the 6-digit code sent to your email."}
            </Text>
          </View>

          {step === "request" ? (
            <View style={styles.formStack}>
              <View style={[styles.fieldBlock, { borderBottomColor: underlineColor("email") }]}>
                <Text style={[styles.label, { color: c.textMuted }]}>Registered email</Text>
                <TextInput
                  nativeID="forgot-email"
                  style={[styles.input, { color: c.text }]}
                  placeholder="name@example.com"
                  placeholderTextColor={c.textMuted}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoComplete="email"
                  value={email}
                  onChangeText={setEmail}
                  onFocus={() => setFocusedField("email")}
                  onBlur={() => setFocusedField(null)}
                />
              </View>

              <Pressable
                style={({ pressed }) => [
                  styles.submitBtn,
                  { backgroundColor: c.primary, opacity: isLoading ? 0.7 : pressed ? 0.88 : 1 },
                ]}
                onPress={handleInitiateRecovery}
                disabled={isLoading}
                accessibilityRole="button"
              >
                {isLoading ? (
                  <ActivityIndicator color={c.onPrimary} size="small" />
                ) : (
                  <View style={styles.btnInner}>
                    <Text style={[styles.btnText, { color: c.onPrimary }]}>Continue</Text>
                    <Ionicons name="arrow-forward" size={18} color={c.onPrimary} />
                  </View>
                )}
              </Pressable>
            </View>
          ) : (
            <View style={styles.formStack}>
              <View style={[styles.fieldBlock, { borderBottomColor: underlineColor("code") }]}>
                <Text style={[styles.label, { color: c.textMuted }]}>
                  {hasSecurityPin ? "6-digit Security PIN" : "6-digit verification code"}
                </Text>
                <TextInput
                  nativeID="forgot-code"
                  style={[styles.input, { color: c.text, letterSpacing: 6, fontSize: 22, fontWeight: "700", fontVariant: ["tabular-nums"] }]}
                  placeholder="••••••"
                  placeholderTextColor={c.textMuted}
                  keyboardType="number-pad"
                  maxLength={6}
                  value={code}
                  onChangeText={setCode}
                  secureTextEntry={hasSecurityPin}
                  onFocus={() => setFocusedField("code")}
                  onBlur={() => setFocusedField(null)}
                />
              </View>

              <View style={[styles.fieldBlock, { borderBottomColor: underlineColor("newPass") }]}>
                <Text style={[styles.label, { color: c.textMuted }]}>New password</Text>
                <View style={styles.inputRow}>
                  <TextInput
                    nativeID="forgot-new-password"
                    style={[styles.input, { color: c.text }]}
                    placeholder="Min 6 characters"
                    placeholderTextColor={c.textMuted}
                    secureTextEntry={!showPassword}
                    value={newPassword}
                    onChangeText={setNewPassword}
                    onFocus={() => setFocusedField("newPass")}
                    onBlur={() => setFocusedField(null)}
                  />
                  <Pressable onPress={() => setShowPassword(!showPassword)} hitSlop={hitSlop.md} accessibilityRole="button" style={styles.eyeBtn}>
                    <Ionicons name={showPassword ? "eye-off-outline" : "eye-outline"} size={20} color={c.textMuted} />
                  </Pressable>
                </View>
              </View>

              <View style={[styles.fieldBlock, { borderBottomColor: underlineColor("confPass") }]}>
                <Text style={[styles.label, { color: c.textMuted }]}>Confirm new password</Text>
                <View style={styles.inputRow}>
                  <TextInput
                    nativeID="forgot-confirm-password"
                    style={[styles.input, { color: c.text }]}
                    placeholder="Re-enter password"
                    placeholderTextColor={c.textMuted}
                    secureTextEntry={!showConfirmPassword}
                    value={confirmPassword}
                    onChangeText={setConfirmPassword}
                    onFocus={() => setFocusedField("confPass")}
                    onBlur={() => setFocusedField(null)}
                  />
                  <Pressable onPress={() => setShowConfirmPassword(!showConfirmPassword)} hitSlop={hitSlop.md} accessibilityRole="button" style={styles.eyeBtn}>
                    <Ionicons name={showConfirmPassword ? "eye-off-outline" : "eye-outline"} size={20} color={c.textMuted} />
                  </Pressable>
                </View>
              </View>

              <View style={styles.rowBetween}>
                <Pressable onPress={() => setStep("request")} hitSlop={hitSlop.md} accessibilityRole="button">
                  <Text style={[styles.linkText, { color: c.textMuted }]}>Change email</Text>
                </Pressable>
                {isEmailVerificationEnabled && !hasSecurityPin && (
                  <Pressable onPress={handleInitiateRecovery} disabled={isLoading} hitSlop={hitSlop.md} accessibilityRole="button">
                    <Text style={[styles.linkText, { color: primaryInk }]}>Resend code</Text>
                  </Pressable>
                )}
              </View>

              {fingerprintReady && (
                <Pressable
                  style={[styles.altBtn, { borderColor: c.highlight + "66" }]}
                  onPress={handleFingerprintReset}
                  disabled={isLoading}
                  accessibilityRole="button"
                >
                  <Ionicons name="finger-print-outline" size={19} color={linkInk} />
                  <Text style={[styles.altBtnText, { color: linkInk }]}>Use fingerprint instead</Text>
                </Pressable>
              )}

              <Pressable
                style={({ pressed }) => [
                  styles.submitBtn,
                  { backgroundColor: c.primary, opacity: isLoading ? 0.7 : pressed ? 0.88 : 1 },
                ]}
                onPress={handleResetPassword}
                disabled={isLoading}
                accessibilityRole="button"
              >
                {isLoading ? (
                  <ActivityIndicator color={c.onPrimary} size="small" />
                ) : (
                  <Text style={[styles.btnText, { color: c.onPrimary }]}>Update password</Text>
                )}
              </Pressable>
            </View>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, overflow: "hidden" },
  scrollContent: { flexGrow: 1, paddingHorizontal: spacing.xxl },
  inner: { flex: 1, width: "100%", maxWidth: 420, alignSelf: "center" },
  topBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: spacing.xxl },
  backCircle: { width: 36, height: 36, borderRadius: radius.pill, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  stepRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: spacing.md },
  stepDot: { width: 18, height: 3, borderRadius: 2 },
  stepText: { fontSize: 12, fontWeight: "600", marginLeft: 4 },
  heroBlock: { marginBottom: 28 },
  title: { fontSize: 38, fontWeight: "700", letterSpacing: -1.3, lineHeight: 42, marginBottom: 10 },
  subtitle: { fontSize: 15, lineHeight: 22 },
  formStack: { gap: 20 },
  fieldBlock: { borderBottomWidth: 1.5, paddingBottom: 6 },
  label: { fontSize: 12.5, fontWeight: "600", marginBottom: 2 },
  inputRow: { flexDirection: "row", alignItems: "center", minHeight: 42 },
  input: { flex: 1, fontSize: 17, fontWeight: "500", minHeight: 42, paddingVertical: 6 },
  eyeBtn: { width: 38, height: 38, alignItems: "center", justifyContent: "center" },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  linkText: { fontSize: 13.5, fontWeight: "600" },
  altBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, height: 50, borderRadius: radius.pill, borderWidth: 1 },
  altBtnText: { fontSize: 14.5, fontWeight: "600" },
  submitBtn: { height: 54, borderRadius: radius.pill, justifyContent: "center", alignItems: "center", marginTop: 4 },
  btnInner: { flexDirection: "row", alignItems: "center", gap: 8 },
  btnText: { fontSize: 16, fontWeight: "700" },
});

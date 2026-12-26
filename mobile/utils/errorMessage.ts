/**
 * @file errorMessage.ts
 * @description Centralized, user-friendly error message normalizer.
 * Converts ApiError, fetch/network exceptions, timeouts, HTML/SQL leaks, and Java errors
 * into calm, plain-English messages suitable for UI display.
 */

import { ApiError } from '../services/api';

const TECHNICAL_PATTERNS: Array<{ test: RegExp; message: string }> = [
  { test: /failed to fetch|network request failed|networkerror|load failed|err_network/i, message: 'Couldn’t reach the server. Check your internet connection and try again.' },
  { test: /aborted|aborterror|timed?\s*out/i, message: 'That took too long. Please check your connection and try again.' },
  { test: /unexpected token|json parse|syntaxerror/i, message: 'We received an unexpected reply from the server. Please try again.' },
  { test: /<!doctype|<html|<\/html>/i, message: 'The server is briefly unavailable. Please try again in a moment.' },
  { test: /java\.(lang|sql|io)\.|org\.springframework|jakarta\.persistence|nullpointer|sqlexception/i, message: 'Something went wrong on our side. Please try again.' },
  { test: /database.*warm|service unavailable|503/i, message: 'The server is waking up — please wait a few seconds and try again.' },
  { test: /bad credentials|invalid email\/username or password/i, message: 'That email or password doesn’t match our records.' },
  { test: /rate limit|too many requests|429/i, message: 'Too many attempts right now. Give it a minute and try again.' },
  { test: /payload too large|max upload|413/i, message: 'That file is too large. Try a smaller image or document.' },
];

/** Extracts a clean, user-friendly error message from an unknown exception or `ApiError`. */
export function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    if (error.code === 'NETWORK_OFFLINE') {
      return 'Couldn’t reach the server. Check your internet connection and try again.';
    }
    if (error.code === 'TIMEOUT') {
      return 'That took too long. Please try again.';
    }
    if (error.code === 'DATABASE_WARMUP' || error.status === 503) {
      return 'The server is waking up — please wait a few seconds and try again.';
    }
    if (error.status === 429) {
      return error.message && !TECHNICAL_PATTERNS[7].test.test(error.message)
        ? error.message
        : 'Too many attempts right now. Give it a minute and try again.';
    }
    if (error.status === 413) {
      return 'That file is too large. Try a smaller image or document.';
    }
    if (error.status === 401 && /expired|invalid/i.test(error.message || '')) {
      return 'Your session ended. Sign in again to continue.';
    }
    if (error.message) {
      return sanitizeErrorString(error.message, fallback);
    }
  }

  if (error instanceof Error && error.message) {
    return sanitizeErrorString(error.message, fallback);
  }

  if (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof (error as { message: unknown }).message === 'string' &&
    (error as { message: string }).message.trim().length > 0
  ) {
    return sanitizeErrorString((error as { message: string }).message, fallback);
  }

  return fallback;
}

/** Strips sensitive tokens, stack traces, or raw HTML from an error message string. */
export function sanitizeErrorString(raw: string, fallback: string): string {
  const cleaned = raw.trim();
  if (!cleaned) return fallback;
  for (const rule of TECHNICAL_PATTERNS) {
    if (rule.test.test(cleaned)) {
      return rule.message;
    }
  }
  return cleaned.length > 260 ? `${cleaned.slice(0, 257)}…` : cleaned;
}

/** Returns `true` when an error represents a transient network or 5xx failure safe to retry. */
export function isRetryableError(error: unknown): boolean {
  if (error instanceof ApiError) {
    return (
      error.code === 'NETWORK_OFFLINE' ||
      error.code === 'TIMEOUT' ||
      error.code === 'DATABASE_WARMUP' ||
      error.status === 429 ||
      error.status >= 500
    );
  }
  if (error instanceof Error) {
    return /failed to fetch|network|timed?\s*out/i.test(error.message);
  }
  return false;
}

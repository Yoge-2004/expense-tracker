/**
 * @file apiError.ts
 * @description Structured ApiError exception model and backend ProblemDetail / validation error parser.
 */

/** Optional application-specific request flags layered on top of RequestInit. */
export type ApiRequestOptions = RequestInit & {
  skipAuthRedirect?: boolean;
  skipCache?: boolean;
};

export type ApiErrorCode =
  | 'TIMEOUT'
  | 'NETWORK_OFFLINE'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'VALIDATION_ERROR'
  | 'SERVER_ERROR'
  | 'DATABASE_WARMUP'
  | 'UNKNOWN';

/** Structured HTTP error carrying status code, server message, and retryability metadata. */
export class ApiError extends Error {
  public readonly status: number;
  public readonly code: ApiErrorCode;
  public readonly endpoint: string;
  public readonly method: string;
  public readonly validationErrors?: Record<string, string>;
  public readonly isTimeout: boolean;
  public readonly isNetworkError: boolean;
  public readonly isUnauthorized: boolean;
  public readonly rawPayload?: unknown;

  constructor(params: {
    message: string;
    status?: number;
    code?: ApiErrorCode;
    endpoint?: string;
    method?: string;
    validationErrors?: Record<string, string>;
    rawPayload?: unknown;
  }) {
    super(params.message);
    this.name = 'ApiError';
    this.status = params.status ?? 0;
    this.code = params.code ?? 'UNKNOWN';
    this.endpoint = params.endpoint ?? '';
    this.method = params.method ?? 'GET';
    this.validationErrors = params.validationErrors;
    this.rawPayload = params.rawPayload;
    this.isTimeout = params.code === 'TIMEOUT';
    this.isNetworkError = params.code === 'NETWORK_OFFLINE';
    this.isUnauthorized = params.status === 401;
    Object.setPrototypeOf(this, ApiError.prototype);
  }
}

/** Extracts normalized message, ApiErrorCode, and field-level validation errors from an HTTP response body. */
export function extractErrorDetails(
  text: string,
  status: number
): { message: string; code: ApiErrorCode; validationErrors?: Record<string, string>; payload?: unknown } {
  let message = '';
  let code: ApiErrorCode = 'UNKNOWN';
  let validationErrors: Record<string, string> | undefined;
  let parsedJson: unknown = null;

  if (text) {
    try {
      parsedJson = JSON.parse(text) as unknown;
      if (typeof parsedJson === 'object' && parsedJson !== null) {
        const payload = parsedJson as Record<string, unknown>;
        if (typeof payload.message === 'string' && payload.message.trim()) message = payload.message.trim();
        else if (typeof payload.detail === 'string' && payload.detail.trim()) message = payload.detail.trim();
        else if (typeof payload.error === 'string' && payload.error.trim()) message = payload.error.trim();
        else if (typeof payload.title === 'string' && payload.title.trim()) message = payload.title.trim();

        if (Array.isArray(payload.errors)) {
          validationErrors = {};
          for (const err of payload.errors) {
            if (typeof err !== 'object' || err === null) continue;
            const item = err as Record<string, unknown>;
            if (typeof item.field === 'string' && typeof item.defaultMessage === 'string') {
              validationErrors[item.field] = item.defaultMessage;
            }
          }
          const fieldMsgs = Object.values(validationErrors).join(', ');
          if (fieldMsgs) message = message ? `${message}: ${fieldMsgs}` : fieldMsgs;
        } else if (typeof payload.errors === 'object' && payload.errors !== null) {
          const fieldErrors = payload.errors as Record<string, unknown>;
          const stringErrors: Record<string, string> = {};
          for (const [field, value] of Object.entries(fieldErrors)) {
            if (typeof value === 'string') stringErrors[field] = value;
          }
          if (Object.keys(stringErrors).length > 0) {
            validationErrors = stringErrors;
            const fieldMsgs = Object.values(stringErrors).join(', ');
            if (fieldMsgs && !message.includes(fieldMsgs)) {
              message = message ? `${message}: ${fieldMsgs}` : fieldMsgs;
            }
          }
        }
      }
    } catch {
      if (text.length > 0 && text.length < 250 && !text.includes('<!DOCTYPE') && !text.includes('<html>')) {
        message = text;
      }
    }
  }

  if (status === 400) {
    code = validationErrors ? 'VALIDATION_ERROR' : 'UNKNOWN';
    if (!message) message = 'Please double-check your entries and try again.';
  } else if (status === 401) {
    code = 'UNAUTHORIZED';
    if (!message) message = 'Your session ended. Sign in again to continue.';
  } else if (status === 403) {
    code = 'FORBIDDEN';
    if (!message) message = 'You don’t have permission to do that.';
  } else if (status === 404) {
    code = 'NOT_FOUND';
    if (!message) message = 'We couldn’t find what you were looking for.';
  } else if (status === 409) {
    code = 'VALIDATION_ERROR';
    if (!message) message = 'That item already exists or changed elsewhere. Refresh and try again.';
  } else if (status === 413) {
    code = 'VALIDATION_ERROR';
    if (!message) message = 'That file is too large. Try a smaller image or document.';
  } else if (status === 429) {
    code = 'SERVER_ERROR';
    if (!message) message = 'Too many attempts right now. Give it a minute and try again.';
  } else if (status === 503) {
    code = 'DATABASE_WARMUP';
    if (!message) message = 'The server is waking up (503) — please wait a few seconds and try again.';
  } else if (status === 502 || status === 504) {
    code = 'SERVER_ERROR';
    if (!message) message = `The server is briefly unavailable (${status}). Please try again in a moment.`;
  } else if (status >= 500) {
    code = 'SERVER_ERROR';
    if (!message) message = `Something went wrong on our side (${status}). Please try again shortly.`;
  }

  return {
    message: message || `Server returned error (${status}).`,
    code,
    validationErrors,
    payload: parsedJson,
  };
}

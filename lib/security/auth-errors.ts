/**
 * Maps Supabase Auth errors to stable, user-safe messages so raw provider
 * text (internal details, stack-ish strings, upstream wording changes) is
 * never echoed to the browser. Unknown errors are logged server-side and
 * replaced with a generic fallback.
 */

interface AuthErrorLike {
  code?: string;
  status?: number;
  message?: string;
}

export interface SafeAuthError {
  message: string;
  status: number;
}

const KNOWN: Record<string, SafeAuthError> = {
  invalid_credentials: { message: "Invalid email or password.", status: 401 },
  email_not_confirmed: {
    message: "Please confirm your email address before signing in.",
    status: 403,
  },
  user_banned: {
    message: "This account has been suspended. Contact support.",
    status: 403,
  },
  user_already_exists: {
    message: "An account with this email already exists. Please sign in instead.",
    status: 409,
  },
  email_exists: {
    message: "An account with this email already exists. Please sign in instead.",
    status: 409,
  },
  weak_password: {
    message: "Please choose a stronger password (at least 8 characters, mixing letters and numbers).",
    status: 400,
  },
  over_request_rate_limit: {
    message: "Too many attempts. Please wait a moment and try again.",
    status: 429,
  },
  over_email_send_rate_limit: {
    message: "Too many attempts. Please wait a moment and try again.",
    status: 429,
  },
  otp_expired: {
    message: "This verification link has expired or has already been used.",
    status: 400,
  },
  flow_state_expired: {
    message: "Your verification session expired. Please request a new verification email.",
    status: 400,
  },
};

export function toSafeAuthError(
  error: AuthErrorLike | null | undefined,
  fallback: SafeAuthError,
  context: string,
): SafeAuthError {
  const code = error?.code ?? "";
  if (KNOWN[code]) return KNOWN[code];

  // Older Supabase versions omit `code`; fall back to well-known message text.
  const msg = (error?.message ?? "").toLowerCase();
  if (msg.includes("invalid login credentials")) return KNOWN.invalid_credentials;
  if (msg.includes("email not confirmed")) return KNOWN.email_not_confirmed;
  if (msg.includes("already") && (msg.includes("registered") || msg.includes("exists"))) {
    return KNOWN.user_already_exists;
  }

  if (error) {
    console.error(`[auth:${context}]`, { code: error.code, status: error.status, message: error.message });
  }
  return fallback;
}

/** Logs an unexpected exception and returns a generic 500 message. */
export function logUnexpectedAuthError(context: string, err: unknown): SafeAuthError {
  console.error(`[auth:${context}] unexpected error`, err);
  return { message: "Something went wrong. Please try again.", status: 500 };
}

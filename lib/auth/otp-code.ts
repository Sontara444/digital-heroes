/**
 * Shared 6-digit Email OTP constants and string-safe input helpers.
 * Never convert OTP tokens to numbers so leading zeros (e.g. "004819") stay intact.
 */
export const OTP_LENGTH = 6;
export const SIX_DIGIT_OTP_REGEX = /^\d{6}$/;

export function normalizeOtpToken(raw: unknown): string {
  return typeof raw === "string" ? raw.trim() : "";
}

export type OtpDigitsResult =
  | { kind: "ok"; digits: string[]; nextFocusIndex: number | null }
  | { kind: "empty" }
  | { kind: "length_mismatch"; actualDigits: number };

export function formatOtpLengthErrorMessage(actualDigits: number): string {
  return `Expected a ${OTP_LENGTH}-digit login code (got ${actualDigits} digits). Check your latest 6-digit email or request a new code.`;
}

/**
 * Parses clipboard text pasted into the 6-digit OTP grid.
 * Rejects codes longer than 6 digits instead of silently truncating an 8-digit OTP.
 */
export function parsePastedOtpDigits(clipboardText: string): OtpDigitsResult {
  const cleaned = clipboardText.replace(/\D/g, "");
  if (!cleaned) {
    return { kind: "empty" };
  }
  if (cleaned.length > OTP_LENGTH) {
    return { kind: "length_mismatch", actualDigits: cleaned.length };
  }
  const digits = Array.from({ length: OTP_LENGTH }, (_, i) => cleaned[i] ?? "");
  return {
    kind: "ok",
    digits,
    nextFocusIndex: Math.max(0, Math.min(OTP_LENGTH - 1, cleaned.length - 1)),
  };
}

/**
 * Applies a single-box change or OS autofill string to the 6-digit OTP state
 * while preserving leading zeros and rejecting multi-digit codes exceeding 6 digits.
 */
export function applyOtpDigitChange(
  prevDigits: string[],
  index: number,
  rawValue: string,
): OtpDigitsResult {
  const cleaned = rawValue.replace(/\D/g, "");
  if (!cleaned) {
    return {
      kind: "ok",
      digits: prevDigits.map((d, i) => (i === index ? "" : d)),
      nextFocusIndex: null,
    };
  }

  if (cleaned.length > OTP_LENGTH) {
    return { kind: "length_mismatch", actualDigits: cleaned.length };
  }

  // Typing over an already-filled single-digit box yields 2 chars; keep only the newly entered digit.
  if (cleaned.length === 2 && prevDigits[index]) {
    const typedDigit = cleaned[0] === prevDigits[index] ? cleaned[1] : cleaned[0];
    return {
      kind: "ok",
      digits: prevDigits.map((d, i) => (i === index ? typedDigit : d)),
      nextFocusIndex: index < OTP_LENGTH - 1 ? index + 1 : null,
    };
  }

  if (cleaned.length > 1) {
    const startIndex = cleaned.length === OTP_LENGTH ? 0 : index;
    const next = [...prevDigits];
    for (let offset = 0; offset < cleaned.length && startIndex + offset < OTP_LENGTH; offset++) {
      next[startIndex + offset] = cleaned[offset];
    }
    return {
      kind: "ok",
      digits: next,
      nextFocusIndex: Math.min(OTP_LENGTH - 1, startIndex + cleaned.length - 1),
    };
  }

  return {
    kind: "ok",
    digits: prevDigits.map((d, i) => (i === index ? cleaned : d)),
    nextFocusIndex: index < OTP_LENGTH - 1 ? index + 1 : null,
  };
}

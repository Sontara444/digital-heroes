import { describe, expect, it } from "vitest";
import {
  OTP_LENGTH,
  SIX_DIGIT_OTP_REGEX,
  applyOtpDigitChange,
  formatOtpLengthErrorMessage,
  normalizeOtpToken,
  parsePastedOtpDigits,
} from "@/lib/auth/otp-code";

describe("6-digit OTP input & string helpers", () => {
  it("preserves leading zeros and rejects numeric-style stripping", () => {
    expect(OTP_LENGTH).toBe(6);
    expect(normalizeOtpToken("  004819  ")).toBe("004819");
    expect(SIX_DIGIT_OTP_REGEX.test("004819")).toBe(true);
    expect(SIX_DIGIT_OTP_REGEX.test("19462378")).toBe(false);
    expect(SIX_DIGIT_OTP_REGEX.test("12345")).toBe(false);
  });

  it("rejects pasted codes longer than 6 digits instead of silently truncating", () => {
    const eightDigitPaste = parsePastedOtpDigits("19462378");
    expect(eightDigitPaste).toEqual({ kind: "length_mismatch", actualDigits: 8 });
    expect(formatOtpLengthErrorMessage(8)).toContain("got 8 digits");

    const spacedEightDigits = parsePastedOtpDigits("1946 2378");
    expect(spacedEightDigits).toEqual({ kind: "length_mismatch", actualDigits: 8 });
  });

  it("pastes valid 6-digit codes including leading zeros accurately", () => {
    const result = parsePastedOtpDigits(" 007-123 ");
    expect(result).toEqual({
      kind: "ok",
      digits: ["0", "0", "7", "1", "2", "3"],
      nextFocusIndex: 5,
    });
  });

  it("handles single-box replacement, autofill, and >6-digit rejection safely", () => {
    const empty = ["", "", "", "", "", ""];

    // Typing "0" into box 0 preserves "0" string and advances focus to box 1.
    expect(applyOtpDigitChange(empty, 0, "0")).toEqual({
      kind: "ok",
      digits: ["0", "", "", "", "", ""],
      nextFocusIndex: 1,
    });

    // Overtyping "5" into already-filled box 0 replaces only box 0 without spilling to box 1.
    expect(applyOtpDigitChange(["1", "9", "", "", "", ""], 0, "15")).toEqual({
      kind: "ok",
      digits: ["5", "9", "", "", "", ""],
      nextFocusIndex: 1,
    });

    // OS one-time-code autofill of 6 digits with leading zeros populates all boxes cleanly.
    expect(applyOtpDigitChange(empty, 0, "009412")).toEqual({
      kind: "ok",
      digits: ["0", "0", "9", "4", "1", "2"],
      nextFocusIndex: 5,
    });

    // OS autofill or paste via change event exceeding 6 digits fails closed instead of slicing.
    expect(applyOtpDigitChange(empty, 0, "19462378")).toEqual({
      kind: "length_mismatch",
      actualDigits: 8,
    });
  });
});

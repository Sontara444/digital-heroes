"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, CheckCircle2, KeyRound, Loader2, Mail, RefreshCw } from "lucide-react";
import { z } from "zod";
import { useToast } from "@/components/ui/ToastProvider";
import {
  OTP_LENGTH,
  SIX_DIGIT_OTP_REGEX,
  applyOtpDigitChange,
  formatOtpLengthErrorMessage,
  parsePastedOtpDigits,
} from "@/lib/auth/otp-code";

interface EmailOtpLoginFormProps {
  email: string;
  onEmailChange: (value: string) => void;
  safeNextParam: string;
  onClearError: () => void;
  onError: (message: string) => void;
  onNeedsVerification: (message: string) => void;
}

const INPUT_CLASS =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 shadow-xs outline-none transition placeholder:text-slate-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15";

const LABEL_CLASS = "mb-1.5 block text-sm font-medium text-slate-700";

const EMPTY_DIGITS = Array.from({ length: OTP_LENGTH }, () => "");

export function EmailOtpLoginForm({
  email,
  onEmailChange,
  safeNextParam,
  onClearError,
  onError,
  onNeedsVerification,
}: EmailOtpLoginFormProps) {
  const toast = useToast();
  const [step, setStep] = useState<"request" | "verify">("request");
  const [digits, setDigits] = useState<string[]>(EMPTY_DIGITS);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [cooldownEmail, setCooldownEmail] = useState<string | null>(null);
  const [sentToEmail, setSentToEmail] = useState<string>("");
  const [sentNotice, setSentNotice] = useState<string | null>(null);
  const digitRefs = useRef<Array<HTMLInputElement | null>>([]);

  const otpCode = digits.join("");
  const normalizedEmail = email.trim().toLowerCase();
  const targetVerifyEmail = sentToEmail || normalizedEmail;
  const effectiveCooldownSeconds =
    cooldownEmail === normalizedEmail ? cooldownSeconds : 0;
  const hasCooldown = cooldownSeconds > 0;

  useEffect(() => {
    if (!hasCooldown) return;
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [hasCooldown]);

  async function requestOtp(isResend = false) {
    onClearError();
    const emailCheck = z
      .string()
      .trim()
      .email("Please enter a valid email address.")
      .safeParse(email);
    if (!emailCheck.success) {
      const msg = emailCheck.error.issues[0]?.message ?? "Please enter a valid email address.";
      onError(msg);
      toast.error("Valid email needed", msg);
      return;
    }

    setSendingOtp(true);
    try {
      const res = await fetch("/api/auth/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ email: emailCheck.data.toLowerCase() }),
      });

      const payload = (await res.json()) as {
        ok?: boolean;
        email?: string;
        cooldownSeconds?: number;
        retryAfterSeconds?: number;
        requiresEmailVerification?: boolean;
        message?: string;
        error?: string;
      };

      if (res.status === 429 && typeof payload.retryAfterSeconds === "number") {
        setCooldownEmail(emailCheck.data.toLowerCase());
        setCooldownSeconds(Math.max(1, payload.retryAfterSeconds));
      }

      if (!res.ok || !payload.ok) {
        const msg = payload.error ?? "Could not send login code. Please try again.";
        if (payload.requiresEmailVerification) {
          onNeedsVerification(msg);
        } else {
          onError(msg);
        }
        toast.error(isResend ? "Resend failed" : "Could not send code", msg);
        return;
      }

      const targetEmail = payload.email ?? emailCheck.data.toLowerCase();
      setCooldownEmail(targetEmail);
      setSentToEmail(targetEmail);
      setCooldownSeconds(payload.cooldownSeconds ?? 60);
      setStep("verify");
      setDigits(EMPTY_DIGITS);
      setSentNotice(`We sent a 6-digit login code to ${targetEmail}.`);
      toast.success(
        isResend ? "New login code sent" : "Login code sent",
        `Check ${targetEmail} for your 6-digit OTP.`,
      );
      window.setTimeout(() => {
        digitRefs.current[0]?.focus();
      }, 20);
    } catch {
      const msg = "Network error while sending login code. Please try again.";
      onError(msg);
      toast.error("Network error", msg);
    } finally {
      setSendingOtp(false);
    }
  }

  async function handleRequestSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await requestOtp(false);
  }

  async function handleVerifySubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onClearError();

    if (!SIX_DIGIT_OTP_REGEX.test(otpCode)) {
      const msg = "Please enter the complete 6-digit code from your email.";
      onError(msg);
      toast.error("Incomplete code", msg);
      return;
    }

    setVerifyingOtp(true);
    try {
      const res = await fetch("/api/auth/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          email: targetVerifyEmail,
          token: otpCode,
        }),
      });

      const payload = (await res.json()) as {
        ok?: boolean;
        email?: string;
        destination?: string;
        requiresEmailVerification?: boolean;
        error?: string;
      };

      if (!res.ok || !payload.ok) {
        const msg = payload.error ?? "Invalid or expired code. Please try again.";
        if (payload.requiresEmailVerification) {
          onNeedsVerification(msg);
        } else {
          onError(msg);
        }
        toast.error("Verification failed", msg);
        return;
      }

      if (
        payload.email &&
        payload.email.trim().toLowerCase() !== targetVerifyEmail
      ) {
        const msg =
          "Verified session email does not match your login email. Please try again.";
        onError(msg);
        toast.error("Account mismatch", msg);
        return;
      }

      toast.success("Welcome back", "Signed in cleanly. Redirecting to your workspace…");
      const destination = safeNextParam || payload.destination || "/dashboard";
      window.location.assign(destination);
    } catch {
      const msg = "Network error while verifying your code. Please try again.";
      onError(msg);
      toast.error("Network error", msg);
    } finally {
      setVerifyingOtp(false);
    }
  }

  function reportOtpLengthMismatch(actualDigits: number) {
    const msg = formatOtpLengthErrorMessage(actualDigits);
    onError(msg);
    toast.error("Invalid code length", msg);
  }

  function handleDigitChange(index: number, rawValue: string) {
    const result = applyOtpDigitChange(digits, index, rawValue);
    if (result.kind === "length_mismatch") {
      reportOtpLengthMismatch(result.actualDigits);
      return;
    }
    if (result.kind === "ok") {
      if (rawValue.replace(/\D/g, "")) {
        onClearError();
      }
      setDigits(result.digits);
      if (result.nextFocusIndex !== null) {
        digitRefs.current[result.nextFocusIndex]?.focus();
      }
    }
  }

  function handleDigitKeyDown(index: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace" && !digits[index] && index > 0) {
      e.preventDefault();
      setDigits((prev) => prev.map((d, i) => (i === index - 1 ? "" : d)));
      digitRefs.current[index - 1]?.focus();
    } else if (e.key === "ArrowLeft" && index > 0) {
      e.preventDefault();
      digitRefs.current[index - 1]?.focus();
    } else if (e.key === "ArrowRight" && index < OTP_LENGTH - 1) {
      e.preventDefault();
      digitRefs.current[index + 1]?.focus();
    }
  }

  function handlePaste(e: React.ClipboardEvent<HTMLInputElement>) {
    const result = parsePastedOtpDigits(e.clipboardData.getData("text"));
    if (result.kind === "empty") return;
    e.preventDefault();
    if (result.kind === "length_mismatch") {
      reportOtpLengthMismatch(result.actualDigits);
      return;
    }
    onClearError();
    setDigits(result.digits);
    if (result.nextFocusIndex !== null) {
      digitRefs.current[result.nextFocusIndex]?.focus();
    }
  }

  function handleChangeEmail() {
    onClearError();
    setSentNotice(null);
    setSentToEmail("");
    setDigits(EMPTY_DIGITS);
    setStep("request");
  }

  if (step === "verify") {
    return (
      <form onSubmit={handleVerifySubmit} className="space-y-5" noValidate>
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2 text-xs text-slate-700">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <div>
                <p className="font-medium text-slate-900">
                  {sentNotice ?? `Code sent to ${normalizedEmail}`}
                </p>
                <p className="mt-0.5 text-slate-500">
                  Enter the 6-digit one-time code from your inbox.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleChangeEmail}
              disabled={verifyingOtp || sendingOtp}
              className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-brand-600 hover:text-brand-700 disabled:opacity-50"
            >
              <ArrowLeft className="h-3 w-3" />
              Change email
            </button>
          </div>
        </div>

        <div>
          <label htmlFor="otp-digit-0" className={LABEL_CLASS}>
            6-digit login code
          </label>
          <div className="grid grid-cols-6 gap-2 sm:gap-2.5">
            {digits.map((digit, index) => (
              <input
                key={index}
                id={`otp-digit-${index}`}
                ref={(el) => {
                  digitRefs.current[index] = el;
                }}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={OTP_LENGTH}
                autoComplete={index === 0 ? "one-time-code" : "off"}
                aria-label={`OTP digit ${index + 1} of ${OTP_LENGTH}`}
                value={digit}
                onChange={(e) => handleDigitChange(index, e.target.value)}
                onKeyDown={(e) => handleDigitKeyDown(index, e)}
                onPaste={handlePaste}
                className="h-12 w-full rounded-lg border border-slate-300 bg-white text-center font-mono text-lg font-semibold text-slate-900 shadow-xs outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15"
              />
            ))}
          </div>
        </div>

        <button
          type="submit"
          disabled={verifyingOtp || otpCode.length !== OTP_LENGTH}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:opacity-60"
        >
          {verifyingOtp ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <KeyRound className="h-4 w-4" />
          )}
          {verifyingOtp ? "Verifying code…" : "Verify & Sign in"}
        </button>

        <div className="flex items-center justify-between gap-3 pt-1 text-xs">
          <span className="text-slate-500">Didn&apos;t receive the code?</span>
          <button
            type="button"
            disabled={effectiveCooldownSeconds > 0 || sendingOtp || verifyingOtp}
            onClick={() => void requestOtp(true)}
            className="inline-flex items-center gap-1.5 font-semibold text-brand-600 hover:text-brand-700 disabled:cursor-not-allowed disabled:text-slate-400"
          >
            {sendingOtp ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            {sendingOtp
              ? "Sending…"
              : effectiveCooldownSeconds > 0
                ? `Resend OTP in ${effectiveCooldownSeconds}s`
                : "Resend OTP"}
          </button>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={handleRequestSubmit} className="space-y-5" noValidate>
      <div>
        <label htmlFor="otp-email" className={LABEL_CLASS}>
          Registered email address
        </label>
        <input
          id="otp-email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => onEmailChange(e.target.value)}
          placeholder="you@company.com"
          className={INPUT_CLASS}
        />
        <p className="mt-1.5 text-xs text-slate-500">
          We&apos;ll email a 6-digit one-time login code to verified accounts — no password
          required.
        </p>
      </div>

      <button
        type="submit"
        disabled={sendingOtp || effectiveCooldownSeconds > 0}
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:opacity-60"
      >
        {sendingOtp ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Mail className="h-4 w-4" />
        )}
        {sendingOtp
          ? "Sending code…"
          : effectiveCooldownSeconds > 0
            ? `Wait ${effectiveCooldownSeconds}s to send code`
            : "Send login OTP"}
      </button>
    </form>
  );
}

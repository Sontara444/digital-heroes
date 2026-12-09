"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { z } from "zod";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  MailCheck,
  RefreshCw,
} from "lucide-react";
import {
  buildAuthHrefWithIntent,
  getSafeRedirectPath,
} from "@/lib/auth/redirect-url";
import { EmailOtpLoginForm } from "@/components/auth/EmailOtpLoginForm";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/ToastProvider";

const loginSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address."),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters long."),
});

const signupSchema = loginSchema.extend({
  fullName: z
    .string()
    .trim()
    .min(2, "Please enter your full name (at least 2 characters)."),
});

interface AuthFormProps {
  mode: "login" | "signup";
  activeUserEmail?: string | null;
  activeDashboardHref?: string;
}

const INPUT_CLASS =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 shadow-xs outline-none transition placeholder:text-slate-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15";

const LABEL_CLASS = "mb-1.5 block text-sm font-medium text-slate-700";

function getIntentDescription(safeNext: string): string | null {
  if (!safeNext) return null;
  if (safeNext.startsWith("/designer")) {
    return "Your selected product specifications will load automatically in the designer once you sign in.";
  }
  if (safeNext.startsWith("/checkout")) {
    return "You will return directly to checkout with your selected design and approved proof.";
  }
  if (safeNext.startsWith("/configure")) {
    return "Your configured dimensions, material and quantity are preserved so we can save your quote.";
  }
  return null;
}

function getCallbackNotice(
  searchParams: URLSearchParams,
  safeNext: string,
): {
  tone: "success" | "warning" | "error";
  message: string;
  allowResend: boolean;
} | null {
  if (searchParams.get("verified") === "1") {
    return {
      tone: "success",
      message: safeNext
        ? "Your email address is verified. Sign in below to continue where you left off."
        : "Your email address is verified. Sign in below to access your account.",
      allowResend: false,
    };
  }

  const verification = searchParams.get("verification");
  if (verification === "expired") {
    return {
      tone: "warning",
      message:
        "This verification link has expired or has already been used. Request a new verification email below.",
      allowResend: true,
    };
  }
  if (verification === "pkce_mismatch") {
    return {
      tone: "warning",
      message:
        "Please open your verification link in the same browser you used to sign up, or request a new verification link below.",
      allowResend: true,
    };
  }
  if (verification === "required") {
    return {
      tone: "warning",
      message:
        "Please verify your email address before accessing your dashboard or checkout.",
      allowResend: true,
    };
  }
  if (verification === "invalid") {
    return {
      tone: "error",
      message:
        "This verification link is invalid or incomplete. Request a new verification email or sign in.",
      allowResend: true,
    };
  }

  const callbackError = searchParams.get("error");
  if (callbackError === "missing_auth_code") {
    return {
      tone: "error",
      message: "Verification link was incomplete. Please sign in or request a new link.",
      allowResend: true,
    };
  }
  if (callbackError === "auth_callback_failed") {
    return {
      tone: "error",
      message: "Could not verify your session link. Please try again or request a new link.",
      allowResend: true,
    };
  }
  if (callbackError === "account_suspended") {
    return {
      tone: "error",
      message: "This account has been suspended. Contact support.",
      allowResend: false,
    };
  }

  return null;
}

export function AuthForm({
  mode,
  activeUserEmail = null,
  activeDashboardHref = "/dashboard",
}: AuthFormProps) {
  const searchParams = useSearchParams();
  const toast = useToast();
  const isSignup = mode === "signup";

  const [loginMethod, setLoginMethod] = useState<"otp" | "password">("otp");
  const [currentSessionEmail, setCurrentSessionEmail] = useState<string | null>(
    activeUserEmail,
  );
  const [signingOutCurrent, setSigningOutCurrent] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [needsVerificationPrompt, setNeedsVerificationPrompt] = useState(false);
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState<string | null>(
    null,
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const safeNextParam = getSafeRedirectPath(searchParams.get("next"), "");
  const callbackNotice = getCallbackNotice(searchParams, safeNextParam);
  const intentDescription = getIntentDescription(safeNextParam);

  async function handleResendVerification(targetEmail?: string) {
    const emailToVerify = (targetEmail ?? email).trim().toLowerCase();
    const emailCheck = z.string().email().safeParse(emailToVerify);
    if (!emailCheck.success) {
      const msg = "Enter your email address above so we know where to send the link.";
      setErrorMsg(msg);
      toast.warning("Email address needed", msg);
      return;
    }

    setResending(true);
    try {
      const res = await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: emailToVerify,
          next: safeNextParam || undefined,
        }),
      });
      const payload = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        const msg = payload.error ?? "Could not resend verification email.";
        toast.error("Resend failed", msg);
        return;
      }
      toast.success(
        "Verification email sent",
        payload.message ?? `Check ${emailToVerify} for your confirmation link.`,
      );
    } catch {
      toast.error("Network error", "Could not resend verification email right now.");
    } finally {
      setResending(false);
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMsg(null);
    setNeedsVerificationPrompt(false);

    const validation = isSignup
      ? signupSchema.safeParse({ fullName, email, password })
      : loginSchema.safeParse({ email, password });

    if (!validation.success) {
      const msg = validation.error.issues[0]?.message ?? "Invalid input.";
      setErrorMsg(msg);
      toast.error("Please check your details", msg);
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = isSignup ? "/api/auth/signup" : "/api/auth/login";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          ...validation.data,
          ...(isSignup && safeNextParam ? { next: safeNextParam } : {}),
        }),
      });

      const payload = (await res.json()) as {
        ok?: boolean;
        destination?: string;
        requiresEmailVerification?: boolean;
        email?: string;
        message?: string;
        error?: string;
      };

      if (!res.ok || !payload.ok) {
        const msg = payload.error ?? "Authentication failed. Please try again.";
        setErrorMsg(msg);
        if (payload.requiresEmailVerification) {
          setNeedsVerificationPrompt(true);
        }
        toast.error(isSignup ? "Sign up failed" : "Sign in failed", msg);
        return;
      }

      if (isSignup && payload.requiresEmailVerification) {
        const registeredEmail = payload.email ?? validation.data.email.toLowerCase();
        setPendingVerificationEmail(registeredEmail);
        toast.success(
          "Verification email sent",
          `Check ${registeredEmail} to verify your email address.`,
        );
        return;
      }

      const submittedEmail = validation.data.email.trim().toLowerCase();
      if (
        !isSignup &&
        payload.email &&
        payload.email.trim().toLowerCase() !== submittedEmail
      ) {
        const mismatchMsg =
          "Authenticated session email does not match your sign-in email. Please try again.";
        setErrorMsg(mismatchMsg);
        toast.error("Session mismatch", mismatchMsg);
        return;
      }

      toast.success(
        isSignup ? "Account created" : "Welcome back",
        "Redirecting to your workspace...",
      );
      const destination = safeNextParam || payload.destination || "/dashboard";
      window.location.assign(destination);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Network error during authentication. Please try again.";
      setErrorMsg(msg);
      toast.error("Network error", msg);
    } finally {
      setSubmitting(false);
    }
  }

  if (pendingVerificationEmail) {
    return (
      <div className="w-full">
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex items-start justify-between gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
              <MailCheck className="h-5 w-5" />
            </div>
            <Badge tone="warning" dot>
              Unverified · Check inbox
            </Badge>
          </div>

          <h1 className="mt-5 text-2xl font-semibold tracking-tight text-slate-900">
            Verify your email
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            We sent a verification link to{" "}
            <span className="font-medium text-slate-900">{pendingVerificationEmail}</span>.
            Click the link in that email to activate your Digital Heroes account.
          </p>

          <div className="mt-6 space-y-3 border-t border-slate-100 pt-5">
            <button
              type="button"
              disabled={resending}
              onClick={() => void handleResendVerification(pendingVerificationEmail)}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 shadow-xs transition-colors hover:bg-slate-50 disabled:opacity-60"
            >
              {resending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              {resending ? "Sending email…" : "Resend verification email"}
            </button>

            <Link
              href={buildAuthHrefWithIntent("/login", safeNextParam)}
              className="flex w-full items-center justify-center rounded-lg bg-brand-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-600"
            >
              Continue to Sign in
            </Link>
          </div>

          <button
            type="button"
            onClick={() => setPendingVerificationEmail(null)}
            className="mt-4 w-full text-center text-xs font-medium text-slate-500 hover:text-slate-800"
          >
            Used a different email? Go back
          </button>
        </div>
      </div>
    );
  }

  const showResendAction =
    needsVerificationPrompt || Boolean(callbackNotice?.allowResend && !errorMsg);

  function switchLoginMethod(method: "otp" | "password") {
    setLoginMethod(method);
    setErrorMsg(null);
    setNeedsVerificationPrompt(false);
  }

  async function handleSignOutCurrent() {
    setSigningOutCurrent(true);
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
      });
      setCurrentSessionEmail(null);
      toast.info("Signed out", "Active session cleared cleanly.");
    } catch {
      toast.error("Sign out failed", "Could not clear active session.");
    } finally {
      setSigningOutCurrent(false);
    }
  }

  return (
    <div className="w-full">
      {!isSignup && currentSessionEmail && (
        <div
          role="status"
          className="mb-5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs leading-relaxed text-amber-950"
        >
          <p>
            Currently signed in as{" "}
            <span className="font-semibold">{currentSessionEmail}</span>. Signing in with
            another email will replace this session.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <Link
              href={activeDashboardHref}
              className="font-semibold text-amber-900 underline underline-offset-4 hover:opacity-80"
            >
              Open dashboard
            </Link>
            <button
              type="button"
              disabled={signingOutCurrent}
              onClick={() => void handleSignOutCurrent()}
              className="font-semibold text-amber-900 underline underline-offset-4 hover:opacity-80 disabled:opacity-60"
            >
              {signingOutCurrent ? "Signing out…" : "Sign out"}
            </button>
          </div>
        </div>
      )}
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
          {isSignup ? "Create your account" : "Welcome back"}
        </h1>
        <p className="mt-2 text-sm text-slate-500">
          {isSignup
            ? "Save designs, approve proofs and reorder past jobs."
            : "Sign in to manage your orders, proofs and saved designs."}
        </p>
        {intentDescription && (
          <p className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-700">
            {intentDescription}
          </p>
        )}
      </div>

      {!isSignup && (
        <div
          role="tablist"
          aria-label="Sign-in method"
          className="mb-6 grid grid-cols-1 gap-1.5 rounded-xl border border-slate-200 bg-slate-100/80 p-1 sm:grid-cols-2"
        >
          <button
            type="button"
            role="tab"
            aria-selected={loginMethod === "otp"}
            onClick={() => switchLoginMethod("otp")}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold whitespace-nowrap transition-all ${
              loginMethod === "otp"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <KeyRound className="h-3.5 w-3.5 shrink-0" />
            <span>Continue with Email OTP</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={loginMethod === "password"}
            onClick={() => switchLoginMethod("password")}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold whitespace-nowrap transition-all ${
              loginMethod === "password"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Lock className="h-3.5 w-3.5 shrink-0" />
            <span>Sign in with Password</span>
          </button>
        </div>
      )}

      {callbackNotice && !errorMsg && (
        <div
          role={callbackNotice.tone === "error" ? "alert" : "status"}
          className={`mb-5 rounded-lg border px-3.5 py-3 text-sm ${
            callbackNotice.tone === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : callbackNotice.tone === "warning"
                ? "border-amber-200 bg-amber-50 text-amber-900"
                : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          <div className="flex items-start gap-2">
            {callbackNotice.tone === "success" ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span>{callbackNotice.message}</span>
          </div>
          {callbackNotice.allowResend && (
            <button
              type="button"
              disabled={resending}
              onClick={() => void handleResendVerification()}
              className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-semibold underline underline-offset-4 hover:opacity-80 disabled:opacity-60"
            >
              {resending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              {resending ? "Sending…" : "Resend verification email"}
            </button>
          )}
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="mb-5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          {showResendAction && (
            <button
              type="button"
              disabled={resending}
              onClick={() => void handleResendVerification()}
              className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-semibold text-red-900 underline underline-offset-4 hover:opacity-80 disabled:opacity-60"
            >
              {resending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              {resending ? "Sending…" : "Resend verification email"}
            </button>
          )}
        </div>
      )}

      {!isSignup && loginMethod === "otp" ? (
        <EmailOtpLoginForm
          email={email}
          onEmailChange={setEmail}
          safeNextParam={safeNextParam}
          onClearError={() => {
            setErrorMsg(null);
            setNeedsVerificationPrompt(false);
          }}
          onError={(msg) => setErrorMsg(msg)}
          onNeedsVerification={(msg) => {
            setErrorMsg(msg);
            setNeedsVerificationPrompt(true);
          }}
        />
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5" noValidate>
          {isSignup && (
            <div>
              <label htmlFor="auth-full-name" className={LABEL_CLASS}>
                Full name
              </label>
              <input
                id="auth-full-name"
                type="text"
                autoComplete="name"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Alex Morgan"
                className={INPUT_CLASS}
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className={LABEL_CLASS}>
              Email address
            </label>
            <input
              id="auth-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              className={INPUT_CLASS}
            />
          </div>

          <div>
            <label htmlFor="auth-password" className={LABEL_CLASS}>
              Password
            </label>
            <div className="relative">
              <input
                id="auth-password"
                type={showPassword ? "text" : "password"}
                autoComplete={isSignup ? "new-password" : "current-password"}
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isSignup ? "At least 8 characters" : "Enter your password"}
                className={`${INPUT_CLASS} pr-10`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-400 transition-colors hover:text-slate-700"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {isSignup && (
              <p className="mt-1.5 text-xs text-slate-500">Use 8 or more characters.</p>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {submitting
              ? isSignup
                ? "Creating account…"
                : "Signing in…"
              : isSignup
                ? "Create account"
                : "Sign in"}
          </button>
        </form>
      )}

      <p className="mt-8 text-center text-sm text-slate-500">
        {isSignup ? "Already have an account? " : "New to Digital Heroes? "}
        <Link
          href={buildAuthHrefWithIntent(isSignup ? "/login" : "/signup", safeNextParam)}
          className="font-semibold text-brand-600 hover:text-brand-700"
        >
          {isSignup ? "Sign in" : "Create an account"}
        </Link>
      </p>
    </div>
  );
}

"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { z } from "zod";
import { AlertCircle, Eye, EyeOff, Loader2 } from "lucide-react";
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
}

function getSafeNextPath(rawNext: string | null): string | null {
  if (!rawNext || !rawNext.startsWith("/") || rawNext.startsWith("//")) {
    return null;
  }
  return rawNext;
}

const INPUT_CLASS =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 shadow-xs outline-none transition placeholder:text-slate-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15";

const LABEL_CLASS = "mb-1.5 block text-sm font-medium text-slate-700";

export function AuthForm({ mode }: AuthFormProps) {
  const searchParams = useSearchParams();
  const toast = useToast();
  const isSignup = mode === "signup";

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const callbackError = searchParams.get("error");
  const initialBannerError =
    callbackError === "missing_auth_code"
      ? "Verification link was incomplete. Please sign in again."
      : callbackError === "auth_callback_failed"
        ? "Could not verify your session link. Please try signing in again."
        : null;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMsg(null);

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
        body: JSON.stringify(validation.data),
      });

      const payload = (await res.json()) as {
        ok?: boolean;
        destination?: string;
        error?: string;
      };

      if (!res.ok || !payload.ok) {
        const msg = payload.error ?? "Authentication failed. Please try again.";
        setErrorMsg(msg);
        toast.error(isSignup ? "Sign up failed" : "Sign in failed", msg);
        return;
      }

      toast.success(
        isSignup ? "Account created" : "Welcome back",
        "Redirecting to your workspace...",
      );
      const safeNext = getSafeNextPath(searchParams.get("next"));
      const destination = safeNext ?? payload.destination ?? "/dashboard";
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

  const displayedError = errorMsg ?? initialBannerError;

  return (
    <div className="w-full">
      <div className="mb-8">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
          {isSignup ? "Create your account" : "Welcome back"}
        </h1>
        <p className="mt-2 text-sm text-slate-500">
          {isSignup
            ? "Save designs, approve proofs and reorder past jobs."
            : "Sign in to manage your orders, proofs and saved designs."}
        </p>
      </div>

      {displayedError && (
        <div
          role="alert"
          className="mb-5 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          {displayedError}
        </div>
      )}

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

      <p className="mt-8 text-center text-sm text-slate-500">
        {isSignup ? "Already have an account? " : "New to Digital Heroes? "}
        <Link
          href={isSignup ? "/login" : "/signup"}
          className="font-semibold text-brand-600 hover:text-brand-700"
        >
          {isSignup ? "Sign in" : "Create an account"}
        </Link>
      </p>
    </div>
  );
}

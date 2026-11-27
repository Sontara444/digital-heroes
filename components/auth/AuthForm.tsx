"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { z } from "zod";
import { ArrowRight, Loader2, Lock, Mail, User } from "lucide-react";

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

export function AuthForm({ mode }: AuthFormProps) {
  const searchParams = useSearchParams();
  const isSignup = mode === "signup";

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const callbackError = searchParams.get("error");
  const initialBannerError =
    callbackError === "missing_auth_code"
      ? "Verification link was incomplete. Please sign in or request a new link."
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
      setErrorMsg(validation.error.issues[0]?.message ?? "Invalid input.");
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
        setErrorMsg(payload.error ?? "Authentication failed. Please try again.");
        return;
      }

      const safeNext = getSafeNextPath(searchParams.get("next"));
      const destination = safeNext ?? payload.destination ?? "/dashboard";
      // Full navigation ensures fresh server cookies are sent immediately to proxy & RSCs
      window.location.assign(destination);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Network error during authentication. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  const displayedError = errorMsg ?? initialBannerError;

  return (
    <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm sm:p-8">
      <div className="mb-6">
        <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-[#C84B1F]">
          {isSignup ? "New Customer Account" : "Account Access"}
        </p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-zinc-950">
          {isSignup ? "Create your print account" : "Sign in to Digital Heroes"}
        </h1>
        <p className="mt-1.5 text-sm text-zinc-600">
          {isSignup
            ? "Save designs, approve proofs, track production, and reorder in one click."
            : "Access your saved designs, proof approvals, or production queue."}
        </p>
      </div>

      {displayedError && (
        <div
          role="alert"
          className="mb-5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
        >
          {displayedError}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {isSignup && (
          <div>
            <label
              htmlFor="auth-full-name"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-700"
            >
              Full Name
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
              <input
                id="auth-full-name"
                type="text"
                autoComplete="name"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Alex Morgan"
                className="w-full rounded-lg border border-zinc-300 bg-zinc-50 py-2.5 pl-10 pr-3 text-sm text-zinc-950 outline-none transition focus:border-[#C84B1F] focus:bg-white"
              />
            </div>
          </div>
        )}

        <div>
          <label
            htmlFor="auth-email"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-700"
          >
            Email Address
          </label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              id="auth-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              className="w-full rounded-lg border border-zinc-300 bg-zinc-50 py-2.5 pl-10 pr-3 text-sm text-zinc-950 outline-none transition focus:border-[#C84B1F] focus:bg-white"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="auth-password"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-700"
          >
            Password
          </label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              id="auth-password"
              type="password"
              autoComplete={isSignup ? "new-password" : "current-password"}
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              className="w-full rounded-lg border border-zinc-300 bg-zinc-50 py-2.5 pl-10 pr-3 text-sm text-zinc-950 outline-none transition focus:border-[#C84B1F] focus:bg-white"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#C84B1F] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#AE3F18] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              {isSignup ? "Creating account..." : "Signing in..."}
            </>
          ) : (
            <>
              {isSignup ? "Create account" : "Sign in"}
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>
      </form>

      <div className="mt-6 border-t border-zinc-100 pt-4 text-center text-sm text-zinc-600">
        {isSignup ? (
          <>
            Already have an account?{" "}
            <Link
              href="/login"
              className="font-semibold text-zinc-950 underline decoration-[#C84B1F] underline-offset-4 hover:text-[#C84B1F]"
            >
              Sign in
            </Link>
          </>
        ) : (
          <>
            New to Digital Heroes?{" "}
            <Link
              href="/signup"
              className="font-semibold text-zinc-950 underline decoration-[#C84B1F] underline-offset-4 hover:text-[#C84B1F]"
            >
              Create an account
            </Link>
          </>
        )}
      </div>
    </div>
  );
}

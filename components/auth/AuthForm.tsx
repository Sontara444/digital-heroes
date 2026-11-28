"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { z } from "zod";
import { Eye, EyeOff, Loader2 } from "lucide-react";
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
  "w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 outline-none transition focus:border-[#B85D3B] focus:ring-2 focus:ring-[#B85D3B]/15";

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
    <div className="w-full max-w-md rounded-xl border border-gray-200 bg-white p-6 shadow-xs sm:p-8">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold text-gray-900">
          {isSignup ? "Create an account" : "Sign in"}
        </h1>
        <p className="mt-1 text-sm text-gray-600">
          {isSignup
            ? "Save designs, approve proofs, and reorder past jobs."
            : "Access your Digital Heroes account."}
        </p>
      </div>

      {displayedError && (
        <div
          role="alert"
          className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
        >
          {displayedError}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {isSignup && (
          <div>
            <label
              htmlFor="auth-full-name"
              className="mb-1 block text-sm font-medium text-gray-700"
            >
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
          <label
            htmlFor="auth-email"
            className="mb-1 block text-sm font-medium text-gray-700"
          >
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
          <label
            htmlFor="auth-password"
            className="mb-1 block text-sm font-medium text-gray-700"
          >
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
              placeholder="Minimum 8 characters"
              className={`${INPUT_CLASS} pr-10`}
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-gray-400 transition-colors hover:text-gray-700"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="flex w-full items-center justify-center gap-2 rounded-md bg-[#B85D3B] px-4 py-2.5 text-sm font-medium text-white shadow-xs transition-all duration-150 hover:bg-[#9E4E30] active:scale-[0.99] disabled:opacity-50"
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
          {submitting
            ? isSignup
              ? "Creating account..."
              : "Signing in..."
            : isSignup
              ? "Create account"
              : "Sign in"}
        </button>
      </form>

      <div className="mt-6 border-t border-gray-100 pt-4 text-center text-sm text-gray-600">
        {isSignup ? (
          <>
            Already have an account?{" "}
            <Link
              href="/login"
              className="font-medium text-gray-900 underline underline-offset-4 hover:text-[#B85D3B]"
            >
              Sign in
            </Link>
          </>
        ) : (
          <>
            Need an account?{" "}
            <Link
              href="/signup"
              className="font-medium text-gray-900 underline underline-offset-4 hover:text-[#B85D3B]"
            >
              Sign up
            </Link>
          </>
        )}
      </div>
    </div>
  );
}

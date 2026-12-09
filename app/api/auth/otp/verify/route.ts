import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  clearConflictingSession,
  resolveVerifiedLoginSession,
} from "@/lib/auth/login-session";
import {
  RATE_LIMITS,
  enforceRateLimit,
  enforceRateLimitByKey,
} from "@/lib/security/rate-limit";
import { logUnexpectedAuthError, toSafeAuthError } from "@/lib/security/auth-errors";

const verifyOtpSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address."),
  token: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Please enter the 6-digit code from your email."),
});

/**
 * Verifies a 6-digit Email OTP login code and creates an authenticated Supabase
 * session cookie (`POST /api/auth/otp/verify`). Enforces rate limits, blocks
 * unverified/suspended profiles, and resolves role destination.
 */
export async function POST(request: Request) {
  const ipLimited = await enforceRateLimit(request, RATE_LIMITS.authOtpVerify);
  if (ipLimited) return ipLimited;

  try {
    const body = await request.json();
    const parsed = verifyOtpSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid verification code." },
        { status: 400 },
      );
    }

    const email = parsed.data.email.toLowerCase();
    const { token } = parsed.data;

    const emailLimited = await enforceRateLimitByKey(
      `${RATE_LIMITS.authOtpVerifyEmail.bucket}:${email}`,
      RATE_LIMITS.authOtpVerifyEmail,
      (secs) =>
        `Too many incorrect code attempts. Request a new code or wait ${secs} seconds.`,
    );
    if (emailLimited) return emailLimited;

    // Pre-check profile status so pending signup accounts cannot self-confirm via OTP verify.
    const admin = createSupabaseAdminClient();
    const { data: preProfile } = await admin
      .from("profiles")
      .select("id, account_status")
      .eq("email", email)
      .maybeSingle<{ id: string; account_status: "active" | "suspended" | "pending" }>();

    if (!preProfile) {
      return NextResponse.json(
        { error: "No registered account found for this email address. Please sign up first." },
        { status: 404 },
      );
    }
    if (preProfile.account_status === "suspended") {
      return NextResponse.json(
        { error: "This account has been suspended. Contact support." },
        { status: 403 },
      );
    }
    if (preProfile.account_status === "pending") {
      return NextResponse.json(
        {
          error:
            "Please verify your email address using your signup verification link before signing in.",
          requiresEmailVerification: true,
        },
        { status: 403 },
      );
    }

    const supabase = await createSupabaseServerClient();
    await clearConflictingSession(supabase, email);

    const { data, error } = await supabase.auth.verifyOtp({
      email,
      token,
      type: "email",
    });

    if (error || !data.user || !data.session) {
      const safe = toSafeAuthError(
        error,
        {
          message:
            "This 6-digit code is invalid, expired, or has already been used. Request a new code below.",
          status: 400,
        },
        "otp-verify",
      );
      return NextResponse.json({ error: safe.message }, { status: safe.status });
    }

    const sessionUserEmail = (
      data.session as { user?: { email?: string | null } } | null
    )?.user?.email
      ?.trim()
      .toLowerCase();
    if (sessionUserEmail && sessionUserEmail !== email) {
      await supabase.auth.signOut({ scope: "local" });
      return NextResponse.json(
        { error: "Verified session email does not match the requested login email." },
        { status: 403 },
      );
    }

    const resolved = await resolveVerifiedLoginSession({
      supabase,
      user: data.user,
      expectedEmail: email,
      allowPendingPromotion: false,
      autoCreateMissingProfile: false,
    });

    if (!resolved.ok) {
      return NextResponse.json(
        {
          error: resolved.error,
          ...(resolved.requiresEmailVerification ? { requiresEmailVerification: true } : {}),
        },
        { status: resolved.status },
      );
    }

    return NextResponse.json({
      ok: true,
      email: resolved.email,
      role: resolved.role,
      destination: resolved.destination,
      emailVerified: true,
    });
  } catch (err) {
    const safe = logUnexpectedAuthError("otp-verify", err);
    return NextResponse.json({ error: safe.message }, { status: safe.status });
  }
}

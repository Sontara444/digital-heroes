import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  clearConflictingSession,
  resolveVerifiedLoginSession,
} from "@/lib/auth/login-session";
import { RATE_LIMITS, enforceRateLimit } from "@/lib/security/rate-limit";
import { logUnexpectedAuthError, toSafeAuthError } from "@/lib/security/auth-errors";

const loginSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address."),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters long."),
});

/**
 * Server-side Sign-In Endpoint (POST /api/auth/login).
 * Establishes HTTP-only/session cookies via @supabase/ssr, blocks unverified
 * email addresses, activates newly verified pending profiles, and resolves role destination.
 */
export async function POST(request: Request) {
  const limited = await enforceRateLimit(request, RATE_LIMITS.authLogin);
  if (limited) return limited;

  try {
    const body = await request.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid credentials." },
        { status: 400 },
      );
    }

    const email = parsed.data.email.toLowerCase();
    const { password } = parsed.data;

    const supabase = await createSupabaseServerClient();
    await clearConflictingSession(supabase, email);

    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error || !data.user) {
      const safe = toSafeAuthError(
        error,
        { message: "Invalid email or password.", status: 401 },
        "login",
      );
      const isUnconfirmed =
        error?.code === "email_not_confirmed" ||
        (error?.message ?? "").toLowerCase().includes("email not confirmed");

      return NextResponse.json(
        {
          error: safe.message,
          ...(isUnconfirmed ? { requiresEmailVerification: true } : {}),
        },
        { status: safe.status },
      );
    }

    const resolved = await resolveVerifiedLoginSession({
      supabase,
      user: data.user,
      expectedEmail: email,
      allowPendingPromotion: true,
      autoCreateMissingProfile: true,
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
    const safe = logUnexpectedAuthError("login", err);
    return NextResponse.json({ error: safe.message }, { status: safe.status });
  }
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { buildEmailVerificationRedirectUrl } from "@/lib/auth/redirect-url";
import { RATE_LIMITS, enforceRateLimit } from "@/lib/security/rate-limit";
import { logUnexpectedAuthError, toSafeAuthError } from "@/lib/security/auth-errors";

const signupSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Please enter your full name (at least 2 characters).")
    .max(100),
  email: z.string().trim().email("Please enter a valid email address."),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters long.")
    .max(128),
  next: z.string().optional().nullable(),
});

/**
 * Customer Signup Endpoint (POST /api/auth/signup).
 * Registers the user via Supabase Auth (`signUp`) with an `emailRedirectTo`
 * callback URL so Supabase sends a verification email before activating access.
 */
export async function POST(request: Request) {
  const limited = await enforceRateLimit(request, RATE_LIMITS.authSignup);
  if (limited) return limited;

  try {
    const body = await request.json();
    const parsed = signupSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid signup input." },
        { status: 400 },
      );
    }

    const email = parsed.data.email.toLowerCase();
    const { fullName, password, next } = parsed.data;
    const emailRedirectTo = buildEmailVerificationRedirectUrl(request, next);

    const supabase = await createSupabaseServerClient();
    const { data, error: signUpErr } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: fullName },
        emailRedirectTo,
      },
    });

    if (signUpErr || !data.user) {
      const safe = toSafeAuthError(
        signUpErr,
        { message: "Could not create your account. Please try again.", status: 400 },
        "signup:create",
      );
      return NextResponse.json({ error: safe.message }, { status: safe.status });
    }

    // When Confirm Email is enabled, Supabase returns empty `identities` for an existing email.
    if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      return NextResponse.json(
        {
          error: "An account with this email already exists. Please sign in instead.",
        },
        { status: 409 },
      );
    }

    const isConfirmed = Boolean(data.user.email_confirmed_at);
    const admin = createSupabaseAdminClient();

    // Ensure profile exists and remains `pending` until email confirmation completes.
    await admin.from("profiles").upsert(
      {
        id: data.user.id,
        email,
        full_name: fullName,
        role: "customer",
        account_status: isConfirmed ? "active" : "pending",
      },
      { onConflict: "id" },
    );

    if (!isConfirmed || !data.session) {
      return NextResponse.json({
        ok: true,
        requiresEmailVerification: true,
        email,
        userId: data.user.id,
        message:
          "Verification email sent. Please check your inbox and click the link to verify your account.",
      });
    }

    return NextResponse.json({
      ok: true,
      requiresEmailVerification: false,
      destination: "/dashboard",
      userId: data.user.id,
    });
  } catch (err) {
    const safe = logUnexpectedAuthError("signup", err);
    return NextResponse.json({ error: safe.message }, { status: safe.status });
  }
}

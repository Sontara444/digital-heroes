import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { escapeHtml, sendTransactionalEmail } from "@/lib/services/email";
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
});

/**
 * Server-side Customer Signup Endpoint (POST /api/auth/signup).
 * Uses Supabase Admin createUser (`email_confirm: true`) so registration works
 * reliably without hitting Supabase's 2-email/hour built-in SMTP rate limit,
 * then establishes a real cookie-backed Supabase session immediately.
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
    const { fullName, password } = parsed.data;
    const admin = createSupabaseAdminClient();

    const { data: created, error: createErr } =
      await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName },
      });

    if (createErr || !created.user) {
      const safe = toSafeAuthError(
        createErr,
        { message: "Could not create your account. Please try again.", status: 400 },
        "signup:create",
      );
      return NextResponse.json({ error: safe.message }, { status: safe.status });
    }

    // Ensure profile exists even if DB trigger was delayed or customized
    await admin.from("profiles").upsert(
      {
        id: created.user.id,
        email,
        full_name: fullName,
        role: "customer",
        account_status: "active",
      },
      { onConflict: "id", ignoreDuplicates: true },
    );

    // Establish HTTP cookie session immediately via @supabase/ssr server client
    const supabase = await createSupabaseServerClient();
    const { error: signInErr } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (signInErr) {
      const safe = toSafeAuthError(
        signInErr,
        {
          message: "Your account was created, but we couldn't sign you in. Please sign in manually.",
          status: 400,
        },
        "signup:signin",
      );
      return NextResponse.json({ error: safe.message }, { status: safe.status });
    }

    await sendTransactionalEmail({
      to: email,
      subject: "Welcome to Digital Heroes",
      html: `<p>Hi ${escapeHtml(fullName)}, your Digital Heroes customer account is ready. Configure, design, and approve proofs anytime.</p>`,
    });

    return NextResponse.json({
      ok: true,
      destination: "/dashboard",
      userId: created.user.id,
    });
  } catch (err) {
    const safe = logUnexpectedAuthError("signup", err);
    return NextResponse.json({ error: safe.message }, { status: safe.status });
  }
}

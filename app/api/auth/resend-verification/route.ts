import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { buildEmailVerificationRedirectUrl } from "@/lib/auth/redirect-url";
import { RATE_LIMITS, enforceRateLimit } from "@/lib/security/rate-limit";
import { logUnexpectedAuthError, toSafeAuthError } from "@/lib/security/auth-errors";

const resendSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address."),
  next: z.string().optional().nullable(),
});

/**
 * Resends the Supabase Auth signup verification email (POST /api/auth/resend-verification).
 */
export async function POST(request: Request) {
  const limited = await enforceRateLimit(request, RATE_LIMITS.authResend);
  if (limited) return limited;

  try {
    const body = await request.json();
    const parsed = resendSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Please enter a valid email address." },
        { status: 400 },
      );
    }

    const email = parsed.data.email.toLowerCase();
    const emailRedirectTo = buildEmailVerificationRedirectUrl(request, parsed.data.next);
    const supabase = await createSupabaseServerClient();

    const { error } = await supabase.auth.resend({
      type: "signup",
      email,
      options: { emailRedirectTo },
    });

    if (error) {
      const safe = toSafeAuthError(
        error,
        {
          message: "Could not resend verification email right now. Please try again shortly.",
          status: 400,
        },
        "resend-verification",
      );
      if (safe.status === 429) {
        return NextResponse.json({ error: safe.message }, { status: 429 });
      }
    }

    return NextResponse.json({
      ok: true,
      message:
        "If an unverified account exists for that email, a new verification link has been sent.",
    });
  } catch (err) {
    const safe = logUnexpectedAuthError("resend-verification", err);
    return NextResponse.json({ error: safe.message }, { status: safe.status });
  }
}

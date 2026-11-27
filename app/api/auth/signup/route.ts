import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { sendTransactionalEmail } from "@/lib/services/email";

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
      const msg = createErr?.message ?? "Could not create account.";
      const isDuplicate =
        msg.toLowerCase().includes("already") ||
        msg.toLowerCase().includes("registered") ||
        msg.toLowerCase().includes("exists");

      return NextResponse.json(
        {
          error: isDuplicate
            ? "An account with this email already exists. Please sign in instead."
            : msg,
        },
        { status: isDuplicate ? 409 : 400 },
      );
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
      return NextResponse.json(
        { error: signInErr.message },
        { status: 400 },
      );
    }

    await sendTransactionalEmail({
      to: email,
      subject: "Welcome to Digital Heroes",
      html: `<p>Hi ${fullName}, your Digital Heroes customer account is ready. Configure, design, and approve proofs anytime.</p>`,
    });

    return NextResponse.json({
      ok: true,
      destination: "/dashboard",
      userId: created.user.id,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error during registration.",
      },
      { status: 500 },
    );
  }
}

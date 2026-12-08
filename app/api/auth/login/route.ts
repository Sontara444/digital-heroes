import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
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

    if (!data.user.email_confirmed_at) {
      await supabase.auth.signOut();
      return NextResponse.json(
        {
          error: "Please confirm your email address before signing in.",
          requiresEmailVerification: true,
        },
        { status: 403 },
      );
    }

    const admin = createSupabaseAdminClient();
    let { data: profile } = await admin
      .from("profiles")
      .select("id, role, account_status")
      .eq("id", data.user.id)
      .single<{
        id: string;
        role: "customer" | "admin";
        account_status: "active" | "suspended" | "pending";
      }>();

    // Auto-heal missing profile (e.g., if user was manually added in Supabase Auth UI)
    if (!profile) {
      const fullName =
        typeof data.user.user_metadata?.full_name === "string"
          ? data.user.user_metadata.full_name
          : null;
      const { data: inserted } = await admin
        .from("profiles")
        .upsert(
          {
            id: data.user.id,
            email: data.user.email ?? email,
            full_name: fullName,
            role: "customer",
            account_status: "active",
          },
          { onConflict: "id" },
        )
        .select("id, role, account_status")
        .single<{
          id: string;
          role: "customer" | "admin";
          account_status: "active" | "suspended" | "pending";
        }>();
      profile = inserted ?? null;
    } else if (profile.account_status === "pending") {
      // Promote verified accounts verified out-of-band (e.g. another browser/device) to active.
      const { data: activated } = await admin
        .from("profiles")
        .update({ account_status: "active" })
        .eq("id", data.user.id)
        .eq("account_status", "pending")
        .select("id, role, account_status")
        .single<{
          id: string;
          role: "customer" | "admin";
          account_status: "active" | "suspended" | "pending";
        }>();
      if (activated) profile = activated;
    }

    if (profile?.account_status === "suspended") {
      await supabase.auth.signOut();
      return NextResponse.json(
        { error: "This account has been suspended. Contact support." },
        { status: 403 },
      );
    }

    const destination = profile?.role === "admin" ? "/admin" : "/dashboard";

    return NextResponse.json({
      ok: true,
      role: profile?.role ?? "customer",
      destination,
      emailVerified: true,
    });
  } catch (err) {
    const safe = logUnexpectedAuthError("login", err);
    return NextResponse.json({ error: safe.message }, { status: safe.status });
  }
}

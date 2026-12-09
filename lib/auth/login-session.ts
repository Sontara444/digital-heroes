import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { AuthenticatedRole } from "@/types/domain";

interface AuthUserLike {
  id: string;
  email?: string | null;
  email_confirmed_at?: string | null;
  user_metadata?: Record<string, unknown>;
}

interface SupabaseAuthSessionClient {
  auth: {
    signOut: (options?: { scope?: "global" | "local" | "others" }) => Promise<unknown>;
    getClaims?: () => Promise<{ data?: { claims?: Record<string, unknown> | null } | null }>;
    getUser?: () => Promise<{ data?: { user?: { email?: string | null } | null } | null }>;
  };
}

interface ProfileLookupRow {
  id: string;
  email?: string;
  role: AuthenticatedRole;
  account_status: "active" | "suspended" | "pending";
}

export type VerifiedLoginResolution =
  | {
      ok: true;
      email: string;
      role: AuthenticatedRole;
      destination: "/dashboard" | "/admin";
    }
  | {
      ok: false;
      status: 403;
      error: string;
      requiresEmailVerification?: boolean;
    };

/**
 * Clears any pre-existing local browser session cookie if it belongs to a different
 * account than `targetEmail`, preventing a stale session (e.g. another logged-in user)
 * from silently persisting when a login or OTP flow fails or redirects.
 */
export async function clearConflictingSession(
  supabase: SupabaseAuthSessionClient,
  targetEmail: string,
): Promise<boolean> {
  const normalizedTarget = targetEmail.trim().toLowerCase();
  let currentEmail: string | null = null;

  if (typeof supabase.auth.getClaims === "function") {
    const claimsRes = await supabase.auth.getClaims();
    const rawEmail = claimsRes?.data?.claims?.email;
    if (typeof rawEmail === "string" && rawEmail.trim()) {
      currentEmail = rawEmail.trim().toLowerCase();
    }
  }

  if (!currentEmail && typeof supabase.auth.getUser === "function") {
    const userRes = await supabase.auth.getUser();
    const rawEmail = userRes?.data?.user?.email;
    if (typeof rawEmail === "string" && rawEmail.trim()) {
      currentEmail = rawEmail.trim().toLowerCase();
    }
  }

  if (currentEmail && currentEmail !== normalizedTarget) {
    await supabase.auth.signOut({ scope: "local" });
    return true;
  }

  return false;
}

/**
 * Shared profile/status enforcement after credential or OTP verification.
 * Ensures unverified, pending, suspended, or email-mismatched accounts never
 * receive an active login response, and prevents OTP verification from bypassing
 * signup verification.
 */
export async function resolveVerifiedLoginSession(options: {
  supabase: SupabaseAuthSessionClient;
  user: AuthUserLike | null | undefined;
  expectedEmail: string;
  allowPendingPromotion: boolean;
  autoCreateMissingProfile: boolean;
}): Promise<VerifiedLoginResolution> {
  const {
    supabase,
    user,
    expectedEmail,
    allowPendingPromotion,
    autoCreateMissingProfile,
  } = options;

  const normalizedExpectedEmail = expectedEmail.trim().toLowerCase();

  if (!user || !user.email_confirmed_at) {
    await supabase.auth.signOut({ scope: "local" });
    return {
      ok: false,
      status: 403,
      error: "Please confirm your email address before signing in.",
      requiresEmailVerification: true,
    };
  }

  const verifiedUserEmail = user.email?.trim().toLowerCase();
  if (!verifiedUserEmail || verifiedUserEmail !== normalizedExpectedEmail) {
    await supabase.auth.signOut({ scope: "local" });
    return {
      ok: false,
      status: 403,
      error: "Authenticated account email does not match the requested sign-in email.",
    };
  }

  const admin = createSupabaseAdminClient();
  let { data: profile } = await admin
    .from("profiles")
    .select("id, email, role, account_status")
    .eq("id", user.id)
    .single<ProfileLookupRow>();

  if (!profile && autoCreateMissingProfile) {
    const fullName =
      typeof user.user_metadata?.full_name === "string"
        ? user.user_metadata.full_name
        : null;
    const { data: inserted } = await admin
      .from("profiles")
      .upsert(
        {
          id: user.id,
          email: verifiedUserEmail,
          full_name: fullName,
          role: "customer",
          account_status: "active",
        },
        { onConflict: "id" },
      )
      .select("id, email, role, account_status")
      .single<ProfileLookupRow>();
    profile = inserted ?? null;
  } else if (profile?.account_status === "pending") {
    if (!allowPendingPromotion) {
      await supabase.auth.signOut({ scope: "local" });
      return {
        ok: false,
        status: 403,
        error:
          "Please verify your email address using the link sent when you signed up before using Email OTP login.",
        requiresEmailVerification: true,
      };
    }

    const { data: activated } = await admin
      .from("profiles")
      .update({ account_status: "active" })
      .eq("id", user.id)
      .eq("account_status", "pending")
      .select("id, email, role, account_status")
      .single<ProfileLookupRow>();
    if (activated) profile = activated;
  }

  if (!profile) {
    await supabase.auth.signOut({ scope: "local" });
    return {
      ok: false,
      status: 403,
      error: "Please confirm your email address before signing in.",
      requiresEmailVerification: true,
    };
  }

  const profileEmail = profile.email?.trim().toLowerCase();
  if (profile.id !== user.id || (profileEmail && profileEmail !== normalizedExpectedEmail)) {
    await supabase.auth.signOut({ scope: "local" });
    return {
      ok: false,
      status: 403,
      error: "Authenticated profile does not match the requested account email.",
    };
  }

  if (profile.account_status === "suspended") {
    await supabase.auth.signOut({ scope: "local" });
    return {
      ok: false,
      status: 403,
      error: "This account has been suspended. Contact support.",
    };
  }

  const role: AuthenticatedRole = profile.role ?? "customer";
  return {
    ok: true,
    email: verifiedUserEmail,
    role,
    destination: role === "admin" ? "/admin" : "/dashboard",
  };
}

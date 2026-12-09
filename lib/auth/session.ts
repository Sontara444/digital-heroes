import { cache } from "react";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  buildLoginRedirectUrl,
  extractNextRedirectPath,
} from "@/lib/auth/redirect-url";
import type { AuthenticatedRole, Profile } from "@/types/domain";

interface ProfileRow {
  id: string;
  email: string;
  full_name: string | null;
  phone: string | null;
  role: AuthenticatedRole;
  organization_id: string | null;
  account_status: Profile["accountStatus"];
  created_at: string;
  updated_at: string;
}

function mapProfileRow(row: ProfileRow): Profile {
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    phone: row.phone,
    role: row.role,
    organizationId: row.organization_id,
    accountStatus: row.account_status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface SessionContext {
  userId: string;
  email: string;
  emailVerified: boolean;
  profile: Profile;
}

/**
 * Fetches the verified Supabase user and matching `public.profiles` record.
 * Returns null for Public Visitors (unauthenticated) or missing profiles.
 * Memoised per request so layouts and pages share a single lookup.
 */
export const getCurrentSession = cache(async (): Promise<SessionContext | null> => {
  const supabase = await createSupabaseServerClient();
  const { data: claimsData, error: authError } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;
  const userId = typeof claims?.sub === "string" ? claims.sub : null;

  if (authError || !userId) {
    return null;
  }

  let emailVerified: boolean;
  const rawEmailVerified = (claims?.user_metadata as Record<string, unknown> | undefined)
    ?.email_verified;
  if (typeof rawEmailVerified === "boolean") {
    emailVerified = rawEmailVerified;
  } else {
    const { data: userRes } = await supabase.auth.getUser();
    emailVerified = Boolean(userRes.user?.email_confirmed_at);
  }

  const { data: profileRow, error: profileError } = await supabase
    .from("profiles")
    .select(
      "id, email, full_name, phone, role, organization_id, account_status, created_at, updated_at",
    )
    .eq("id", userId)
    .single<ProfileRow>();

  if (profileError || !profileRow || profileRow.id !== userId) {
    return null;
  }

  const claimEmail =
    typeof claims?.email === "string" && claims.email.trim()
      ? claims.email.trim().toLowerCase()
      : null;

  if (
    claimEmail &&
    profileRow.email &&
    profileRow.email.trim().toLowerCase() !== claimEmail
  ) {
    return null;
  }

  return {
    userId,
    email: claimEmail ?? profileRow.email,
    emailVerified,
    profile: mapProfileRow(profileRow),
  };
});

/**
 * Ensures the caller is signed in with a verified email and active profile,
 * otherwise redirects to /login.
 */
export async function requireAuthenticatedUser(
  loginRedirectPath = "/login",
): Promise<SessionContext> {
  const session = await getCurrentSession();
  if (!session) {
    redirect(loginRedirectPath);
  }
  if (!session.emailVerified || session.profile.accountStatus === "pending") {
    const preservedNext = extractNextRedirectPath(loginRedirectPath);
    redirect(buildLoginRedirectUrl(preservedNext, { verificationRequired: true }));
  }
  if (session.profile.accountStatus !== "active") {
    redirect(loginRedirectPath);
  }
  return session;
}

/**
 * Strictly enforces Registered Customer access for /dashboard (PRD §03, §10).
 * Admins are redirected to /admin so customer and admin views stay strictly separated.
 */
export async function requireCustomerUser(): Promise<SessionContext> {
  const session = await requireAuthenticatedUser("/login");
  if (session.profile.role === "admin") {
    redirect("/admin");
  }
  return session;
}

/**
 * Strictly enforces Administrator access for /admin (PRD §03, §11).
 * Customers are redirected back to /dashboard.
 */
export async function requireAdminUser(): Promise<SessionContext> {
  const session = await requireAuthenticatedUser("/login");
  if (session.profile.role !== "admin") {
    redirect("/dashboard");
  }
  return session;
}

/**
 * Role guard for Server API Route Handlers (returns null instead of HTML redirect).
 * Blocks unauthenticated, email-unverified, or inactive accounts.
 */
export async function getAuthorizedApiSession(
  allowedRoles: AuthenticatedRole[],
): Promise<SessionContext | null> {
  const session = await getCurrentSession();
  if (!session || !session.emailVerified || session.profile.accountStatus !== "active") {
    return null;
  }
  if (!allowedRoles.includes(session.profile.role)) {
    return null;
  }
  return session;
}

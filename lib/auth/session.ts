import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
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
  profile: Profile;
}

/**
 * Fetches the verified Supabase user and matching `public.profiles` record.
 * Returns null for Public Visitors (unauthenticated) or inactive accounts.
 */
export async function getCurrentSession(): Promise<SessionContext | null> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return null;
  }

  const { data: profileRow, error: profileError } = await supabase
    .from("profiles")
    .select(
      "id, email, full_name, phone, role, organization_id, account_status, created_at, updated_at",
    )
    .eq("id", user.id)
    .single<ProfileRow>();

  if (profileError || !profileRow) {
    return null;
  }

  return {
    userId: user.id,
    email: user.email ?? profileRow.email,
    profile: mapProfileRow(profileRow),
  };
}

/**
 * Ensures the caller is signed in with an active profile, otherwise redirects to /login.
 */
export async function requireAuthenticatedUser(
  loginRedirectPath = "/login",
): Promise<SessionContext> {
  const session = await getCurrentSession();
  if (!session || session.profile.accountStatus !== "active") {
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
 */
export async function getAuthorizedApiSession(
  allowedRoles: AuthenticatedRole[],
): Promise<SessionContext | null> {
  const session = await getCurrentSession();
  if (!session || session.profile.accountStatus !== "active") {
    return null;
  }
  if (!allowedRoles.includes(session.profile.role)) {
    return null;
  }
  return session;
}

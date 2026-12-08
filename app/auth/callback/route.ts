import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { getSafeRedirectPath } from "@/lib/auth/redirect-url";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { escapeHtml, sendTransactionalEmail } from "@/lib/services/email";

const ALLOWED_OTP_TYPES = new Set<EmailOtpType>([
  "signup",
  "email",
  "recovery",
  "invite",
  "magiclink",
  "email_change",
]);

function mapCallbackErrorCode(
  errorCode: string | null,
  errorMessage: string | null,
): "expired" | "pkce_mismatch" | "invalid" {
  const code = (errorCode ?? "").toLowerCase();
  const msg = (errorMessage ?? "").toLowerCase();

  if (code === "otp_expired" || msg.includes("expired") || msg.includes("already confirmed")) {
    return "expired";
  }
  if (msg.includes("code verifier") || msg.includes("pkce")) {
    return "pkce_mismatch";
  }
  return "invalid";
}

/**
 * Handles Supabase auth email verification callbacks (`?code=...` PKCE and
 * `?token_hash=...&type=signup|email`) and maps expired/invalid links safely.
 */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const rawType = searchParams.get("type");
  const requestedNext = searchParams.get("next");
  const safeNext = getSafeRedirectPath(requestedNext, "");

  function buildCallbackLoginUrl(params: Record<string, string>) {
    const loginUrl = new URL("/login", origin);
    for (const [key, value] of Object.entries(params)) {
      loginUrl.searchParams.set(key, value);
    }
    if (safeNext) {
      loginUrl.searchParams.set("next", safeNext);
    }
    return loginUrl;
  }

  const providerError = searchParams.get("error");
  const providerErrorCode = searchParams.get("error_code");
  const providerErrorDescription = searchParams.get("error_description");

  if (providerError || providerErrorCode) {
    const reason = mapCallbackErrorCode(providerErrorCode, providerErrorDescription);
    return NextResponse.redirect(buildCallbackLoginUrl({ verification: reason }));
  }

  const supabase = await createSupabaseServerClient();
  let verifiedUser: { id: string; email?: string; email_confirmed_at?: string | null; user_metadata?: Record<string, unknown> } | null =
    null;
  let hasActiveSession = false;

  if (tokenHash && rawType && ALLOWED_OTP_TYPES.has(rawType as EmailOtpType)) {
    const { data, error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: rawType as EmailOtpType,
    });
    if (error) {
      const reason = mapCallbackErrorCode(error.code ?? null, error.message);
      return NextResponse.redirect(buildCallbackLoginUrl({ verification: reason }));
    }
    verifiedUser = data.user;
    hasActiveSession = Boolean(data.session);
  } else if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      const reason = mapCallbackErrorCode(error.code ?? null, error.message);
      return NextResponse.redirect(buildCallbackLoginUrl({ verification: reason }));
    }
    verifiedUser = data.user;
    hasActiveSession = Boolean(data.session);
  } else {
    return NextResponse.redirect(buildCallbackLoginUrl({ verification: "invalid" }));
  }

  if (!verifiedUser) {
    const { data: userRes } = await supabase.auth.getUser();
    verifiedUser = userRes.user;
  }

  if (!verifiedUser || !verifiedUser.email_confirmed_at) {
    await supabase.auth.signOut();
    return NextResponse.redirect(buildCallbackLoginUrl({ verification: "invalid" }));
  }

  const admin = createSupabaseAdminClient();
  const { data: existingProfile } = await admin
    .from("profiles")
    .select("role, account_status, full_name")
    .eq("id", verifiedUser.id)
    .maybeSingle<{
      role: "customer" | "admin";
      account_status: "active" | "suspended" | "pending";
      full_name: string | null;
    }>();

  if (existingProfile?.account_status === "suspended") {
    await supabase.auth.signOut();
    return NextResponse.redirect(new URL("/login?error=account_suspended", origin));
  }

  const fullName =
    existingProfile?.full_name ??
    (typeof verifiedUser.user_metadata?.full_name === "string"
      ? verifiedUser.user_metadata.full_name
      : null);

  let resolvedRole: "customer" | "admin" = existingProfile?.role ?? "customer";
  let newlyActivated = false;

  if (!existingProfile) {
    const { data: created } = await admin
      .from("profiles")
      .upsert(
        {
          id: verifiedUser.id,
          email: verifiedUser.email ?? "",
          full_name: fullName,
          role: "customer",
          account_status: "active",
        },
        { onConflict: "id" },
      )
      .select("role")
      .single<{ role: "customer" | "admin" }>();
    if (created?.role) resolvedRole = created.role;
    newlyActivated = true;
  } else if (existingProfile.account_status === "pending") {
    await admin
      .from("profiles")
      .update({ account_status: "active" })
      .eq("id", verifiedUser.id)
      .eq("account_status", "pending");
    newlyActivated = true;
  }

  if (newlyActivated && verifiedUser.email) {
    const greeting = fullName ? escapeHtml(fullName) : "there";
    await sendTransactionalEmail({
      to: verifiedUser.email,
      subject: "Welcome to Digital Heroes — Email Verified",
      html: `<p>Hi ${greeting}, your email is verified and your Digital Heroes account is active. You can now configure, design, approve proofs, and place orders.</p>`,
    });
  }

  if (!hasActiveSession) {
    const { data: sessionData } = await supabase.auth.getSession();
    hasActiveSession = Boolean(sessionData.session);
  }

  if (!hasActiveSession) {
    return NextResponse.redirect(buildCallbackLoginUrl({ verified: "1" }));
  }

  const defaultTarget = resolvedRole === "admin" ? "/admin" : "/dashboard";
  const redirectPath = safeNext || defaultTarget;
  const destinationUrl = new URL(redirectPath, origin);
  destinationUrl.searchParams.set("verified", "1");

  return NextResponse.redirect(destinationUrl);
}

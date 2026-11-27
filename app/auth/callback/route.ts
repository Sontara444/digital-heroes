import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Sanitizes internal redirect targets to prevent open-redirect vulnerabilities.
 */
function resolveSafeRedirectPath(rawNext: string | null, fallback: string): string {
  if (!rawNext || !rawNext.startsWith("/") || rawNext.startsWith("//")) {
    return fallback;
  }
  return rawNext;
}

/**
 * Handles Supabase auth email confirmation / PKCE code exchange (GET /auth/callback).
 */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const requestedNext = searchParams.get("next");

  if (!code) {
    return NextResponse.redirect(
      new URL("/login?error=missing_auth_code", origin),
    );
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    return NextResponse.redirect(
      new URL("/login?error=auth_callback_failed", origin),
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  let defaultTarget = "/dashboard";
  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .single<{ role: "customer" | "admin" }>();

    if (profile?.role === "admin") {
      defaultTarget = "/admin";
    }
  }

  const redirectPath = resolveSafeRedirectPath(requestedNext, defaultTarget);
  return NextResponse.redirect(new URL(redirectPath, origin));
}

import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getPublicEnv, hasSupabaseConfig } from "@/lib/env";

const PROTECTED_PREFIXES = ["/dashboard", "/admin"];

function isProtectedPath(pathname: string) {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/**
 * @supabase/ssr stores the session in `sb-<project-ref>-auth-token` cookies
 * (optionally chunked as `.0`, `.1`, …). Without one there is no session to
 * refresh or verify, so the Supabase client can be skipped entirely.
 */
function hasSupabaseAuthCookie(request: NextRequest) {
  return request.cookies
    .getAll()
    .some(({ name }) => name.startsWith("sb-") && name.includes("-auth-token"));
}

function redirectToLogin(request: NextRequest) {
  const loginUrl = new URL("/login", request.url);
  loginUrl.searchParams.set("next", request.nextUrl.pathname);
  return NextResponse.redirect(loginUrl);
}

/**
 * Next.js 16 Proxy (replaces middleware.ts).
 * Refreshes Supabase JWT/session cookies on incoming requests and blocks
 * unauthenticated visitors from protected customer/admin routes (PRD §03, §13).
 *
 * Performance notes:
 * - Anonymous visitors (no Supabase auth cookie) never touch Supabase here.
 * - Signed-in requests use `getClaims()`, which refreshes an expiring session
 *   exactly like `getUser()` but verifies the JWT locally against the project's
 *   cached JWKS (asymmetric signing keys) instead of a round-trip to the Auth
 *   server on every navigation and prefetch. Projects still on the legacy
 *   HS256 secret transparently fall back to a `getUser()` network check.
 * - Role / account-status checks still happen in the protected layouts via
 *   `requireCustomerUser()` / `requireAdminUser()`.
 */
export async function proxy(request: NextRequest) {
  if (!hasSupabaseConfig()) {
    return NextResponse.next();
  }

  const requiresAuth = isProtectedPath(request.nextUrl.pathname);

  if (!hasSupabaseAuthCookie(request)) {
    return requiresAuth ? redirectToLogin(request) : NextResponse.next();
  }

  let supabaseResponse = NextResponse.next({ request });
  const { supabaseUrl, supabasePublishableKey } = getPublicEnv();

  const supabase = createServerClient(supabaseUrl, supabasePublishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          supabaseResponse.cookies.set(name, value, options);
        });
        // Responses that rotate auth cookies must never be cached by a CDN.
        Object.entries(headers ?? {}).forEach(([key, value]) => {
          supabaseResponse.headers.set(key, value);
        });
      },
    },
  });

  // Do not run code between createServerClient and getClaims(): this call is what
  // refreshes an expired access token and writes the rotated cookies via setAll.
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;

  if (requiresAuth && !userId) {
    const redirect = redirectToLogin(request);
    // Preserve any cookie changes (e.g. a cleared, invalid session).
    supabaseResponse.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    return redirect;
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|gallery/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};

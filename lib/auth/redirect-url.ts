import { getPublicEnv } from "@/lib/env";

/**
 * Resolves the canonical origin (protocol + host) for auth email links in both
 * local development (`http://localhost:3000`) and reverse-proxied production.
 */
export function resolveAppOrigin(request?: Request): string {
  if (request) {
    const forwardedHost = request.headers
      .get("x-forwarded-host")
      ?.split(",")[0]
      ?.trim();
    if (forwardedHost) {
      const forwardedProto = request.headers
        .get("x-forwarded-proto")
        ?.split(",")[0]
        ?.trim();
      const isLocal =
        forwardedHost.startsWith("localhost") ||
        forwardedHost.startsWith("127.0.0.1");
      const proto = forwardedProto || (isLocal ? "http" : "https");
      return `${proto}://${forwardedHost}`;
    }

    try {
      const url = new URL(request.url);
      if (url.origin && url.origin !== "null") {
        return url.origin;
      }
    } catch {
      // Fall back to configured NEXT_PUBLIC_APP_URL below.
    }
  }

  return getPublicEnv().appUrl;
}

/**
 * Prevents open-redirect vulnerabilities by allowing only internal relative paths.
 */
export function getSafeRedirectPath(
  rawNext: string | null | undefined,
  fallback: string,
): string {
  if (
    !rawNext ||
    !rawNext.startsWith("/") ||
    rawNext.startsWith("//") ||
    rawNext.startsWith("/\\")
  ) {
    return fallback;
  }
  return rawNext;
}

/**
 * Builds an internal /login redirect URL while safely preserving the intended destination
 * path + query string and optional verification prompt flag.
 */
export function buildLoginRedirectUrl(
  rawNext?: string | null,
  options?: { verificationRequired?: boolean },
): string {
  const params = new URLSearchParams();
  if (options?.verificationRequired) {
    params.set("verification", "required");
  }
  const safeNext = getSafeRedirectPath(rawNext, "");
  if (safeNext) {
    params.set("next", safeNext);
  }
  const query = params.toString();
  return query ? `/login?${query}` : "/login";
}

/**
 * Preserves the ?next= intent parameter when switching between /login and /signup.
 */
export function buildAuthHrefWithIntent(
  basePath: "/login" | "/signup",
  rawNext?: string | null,
): string {
  const safeNext = getSafeRedirectPath(rawNext, "");
  if (!safeNext) {
    return basePath;
  }
  return `${basePath}?next=${encodeURIComponent(safeNext)}`;
}

/**
 * Extracts and validates a `next` query parameter from an existing auth redirect path
 * such as `/login?next=/designer%3Fproduct%3Dfoo`.
 */
export function extractNextRedirectPath(loginRedirectPath: string): string {
  const queryIndex = loginRedirectPath.indexOf("?");
  if (queryIndex === -1) return "";
  const params = new URLSearchParams(loginRedirectPath.slice(queryIndex + 1));
  return getSafeRedirectPath(params.get("next"), "");
}

/**
 * Builds the Supabase email verification callback URL for local or production.
 */
export function buildEmailVerificationRedirectUrl(
  request?: Request,
  rawNext?: string | null,
): string {
  const origin = resolveAppOrigin(request);
  const callbackUrl = new URL("/auth/callback", origin);
  const safeNext = getSafeRedirectPath(rawNext, "");
  if (safeNext) {
    callbackUrl.searchParams.set("next", safeNext);
  }
  return callbackUrl.toString();
}

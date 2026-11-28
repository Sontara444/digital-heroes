import { NextResponse } from "next/server";

/**
 * Rejects a request whose declared `Content-Length` exceeds `maxBytes` with a
 * 413, BEFORE the body is buffered by `request.json()` / `request.formData()`.
 * Returns null when the request may proceed. Chunked bodies without a
 * Content-Length are not caught here, so handlers must still check sizes after
 * parsing (and the platform body limit still applies).
 */
export function rejectOversizedBody(
  request: Request,
  maxBytes: number,
): NextResponse | null {
  const header = request.headers.get("content-length");
  if (!header) return null;
  const length = Number(header);
  if (Number.isFinite(length) && length > maxBytes) {
    return NextResponse.json(
      { error: "Request body is too large." },
      { status: 413 },
    );
  }
  return null;
}

/**
 * True when a client-supplied storage path is inside the caller's own upload
 * folder (`<userId>/...`) and contains no traversal segments. Uploads are always
 * written under `${session.userId}/`, so anything else references another
 * user's file.
 */
export function isOwnedStoragePath(path: unknown, userId: string): boolean {
  if (typeof path !== "string" || path.length === 0) return false;
  if (!path.startsWith(`${userId}/`)) return false;
  return !path.split("/").some((segment) => segment === ".." || segment === ".");
}

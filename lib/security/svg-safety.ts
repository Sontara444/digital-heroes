/**
 * Defence-in-depth for customer-supplied SVG.
 *
 * Uploaded files live in private buckets and previews are only ever shown via
 * `data:` URLs inside <img>/<image> (where SVG scripts never run), but print
 * artwork has no legitimate reason to carry active content, so it is rejected
 * outright in case a file is ever served directly from an origin.
 */
const ACTIVE_SVG_PATTERNS: RegExp[] = [
  /<script[\s>/]/i,
  /<foreignObject[\s>/]/i,
  /<iframe[\s>/]/i,
  /<embed[\s>/]/i,
  /<object[\s>/]/i,
  /\son[a-z]+\s*=/i, // inline event handlers: onload=, onclick=, ...
  /(?:href|src)\s*=\s*["']?\s*(?:javascript|vbscript|data:text\/html)/i,
  /<!ENTITY/i, // XXE / billion-laughs
];

export function containsActiveSvgContent(svg: string | Buffer): boolean {
  const text = typeof svg === "string" ? svg : svg.toString("utf8");
  return ACTIVE_SVG_PATTERNS.some((pattern) => pattern.test(text));
}

const SAFE_IMAGE_DATA_URL = /^data:image\/(?:png|jpeg|jpg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=\s]+$/;

/** Only allow base64 raster/SVG image data URLs as logo sources in rendered proofs. */
export function isSafeImageDataUrl(value: string | undefined | null): value is string {
  return typeof value === "string" && SAFE_IMAGE_DATA_URL.test(value);
}

import { afterEach, describe, expect, it, vi } from "vitest";
import { renderDesignToSvg } from "../lib/domain/svg-renderer";
import { toSafeAuthError, logUnexpectedAuthError } from "../lib/security/auth-errors";
import { containsActiveSvgContent, isSafeImageDataUrl } from "../lib/security/svg-safety";
import {
  dimensionMm,
  orderQuantity,
  shippingAddressSchema,
} from "../lib/validation/order-inputs";
import type { DesignDocumentState } from "../types/domain";

describe("containsActiveSvgContent", () => {
  it("accepts plain print artwork", () => {
    expect(
      containsActiveSvgContent(
        '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10" fill="#C84B1F"/><text>Online</text></svg>',
      ),
    ).toBe(false);
  });

  it.each([
    ["script tag", "<svg><script>alert(1)</script></svg>"],
    ["event handler", '<svg onload="alert(1)"></svg>'],
    ["handler with spacing", '<svg><rect  onclick = "x()"/></svg>'],
    ["foreignObject", "<svg><foreignObject><div/></foreignObject></svg>"],
    ["javascript href", '<svg><a href="javascript:alert(1)">x</a></svg>'],
    ["html data href", '<svg><a href="data:text/html,<b>">x</a></svg>'],
    ["entity declaration", '<!DOCTYPE svg [<!ENTITY x "y">]><svg/>'],
    ["iframe", "<svg><iframe src=x></iframe></svg>"],
  ])("rejects %s", (_label, svg) => {
    expect(containsActiveSvgContent(svg)).toBe(true);
    expect(containsActiveSvgContent(Buffer.from(svg))).toBe(true);
  });
});

describe("isSafeImageDataUrl", () => {
  it.each([
    "data:image/png;base64,iVBORw0KGgo=",
    "data:image/jpeg;base64,/9j/4AAQ",
    "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=",
  ])("allows %s", (url) => {
    expect(isSafeImageDataUrl(url)).toBe(true);
  });

  it.each([
    "javascript:alert(1)",
    "https://evil.example/logo.png",
    "data:text/html;base64,PGI+",
    'data:image/png;base64,AAA" onload="x',
    "",
    undefined,
  ])("rejects %s", (url) => {
    expect(isSafeImageDataUrl(url)).toBe(false);
  });

  it("drops unsafe logo sources from rendered proofs", () => {
    const doc = {
      mode: "designer",
      widthMm: 100,
      heightMm: 50,
      bleedMm: 0,
      dpi: 300,
      printAreaBounds: { xMm: 0, yMm: 0, widthMm: 100, heightMm: 50 },
      backgroundColorHex: "#FFFFFF",
      elements: [
        {
          id: "l",
          kind: "logo",
          logoDataUrl: "https://evil.example/track.png",
          xMm: 0,
          yMm: 0,
          widthMm: 20,
          heightMm: 20,
          rotationDeg: 0,
        },
      ],
    } as DesignDocumentState;
    const svg = renderDesignToSvg(doc);
    expect(svg).not.toContain("evil.example");
    expect(svg).not.toContain("<image");
  });
});

describe("order input bounds", () => {
  it("rejects absurd dimensions and quantities", () => {
    expect(dimensionMm.safeParse(210).success).toBe(true);
    expect(dimensionMm.safeParse(5001).success).toBe(false);
    expect(dimensionMm.safeParse(Infinity).success).toBe(false);
    expect(dimensionMm.safeParse(0).success).toBe(false);
    expect(orderQuantity.safeParse(100000).success).toBe(true);
    expect(orderQuantity.safeParse(100001).success).toBe(false);
    expect(orderQuantity.safeParse(2.5).success).toBe(false);
  });

  it("caps shipping address field lengths and defaults the country", () => {
    const ok = shippingAddressSchema.parse({
      fullName: "Alex Morgan",
      line1: "1 High Street",
      city: "Leeds",
      postcode: "LS1 1AA",
    });
    expect(ok.country).toBe("United Kingdom");
    expect(
      shippingAddressSchema.safeParse({
        fullName: "x".repeat(121),
        line1: "1 High Street",
        city: "Leeds",
        postcode: "LS1 1AA",
      }).success,
    ).toBe(false);
  });
});

describe("toSafeAuthError", () => {
  const FALLBACK = { message: "Generic.", status: 400 };

  afterEach(() => vi.restoreAllMocks());

  it("maps known Supabase codes to friendly messages", () => {
    expect(toSafeAuthError({ code: "invalid_credentials" }, FALLBACK, "t")).toEqual({
      message: "Invalid email or password.",
      status: 401,
    });
    expect(toSafeAuthError({ code: "email_exists" }, FALLBACK, "t").status).toBe(409);
    expect(toSafeAuthError({ code: "over_request_rate_limit" }, FALLBACK, "t").status).toBe(429);
  });

  it("falls back to message matching when no code is present", () => {
    expect(toSafeAuthError({ message: "Invalid login credentials" }, FALLBACK, "t").status).toBe(401);
    expect(
      toSafeAuthError({ message: "A user with this email address has already been registered" }, FALLBACK, "t")
        .status,
    ).toBe(409);
  });

  it("never leaks unknown provider messages and logs them server-side", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = toSafeAuthError(
      { code: "unexpected_failure", message: "db connection to 10.0.0.5 refused" },
      FALLBACK,
      "login",
    );
    expect(result).toEqual(FALLBACK);
    expect(JSON.stringify(result)).not.toContain("10.0.0.5");
    expect(log).toHaveBeenCalled();
  });

  it("returns a generic 500 for unexpected exceptions", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(logUnexpectedAuthError("signup", new Error("secret internals"))).toEqual({
      message: "Something went wrong. Please try again.",
      status: 500,
    });
  });
});

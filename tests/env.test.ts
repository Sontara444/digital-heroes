import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getPublicEnv, getServerEnv, hasSupabaseConfig } from "../lib/env";

const KEYS = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "NEXT_PUBLIC_APP_URL",
  "SUPABASE_SECRET_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
];

beforeEach(() => {
  for (const key of KEYS) vi.stubEnv(key, undefined as unknown as string);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("hasSupabaseConfig", () => {
  it("is false with nothing set", () => {
    expect(hasSupabaseConfig()).toBe(false);
  });

  it("is false when only the URL is set", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
    expect(hasSupabaseConfig()).toBe(false);
  });

  it("accepts the legacy anon key", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
    expect(hasSupabaseConfig()).toBe(true);
  });
});

describe("getPublicEnv", () => {
  it("returns parsed values with a default app URL", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "pub");
    expect(getPublicEnv()).toEqual({
      supabaseUrl: "https://x.supabase.co",
      supabasePublishableKey: "pub",
      appUrl: "http://localhost:3000",
    });
  });

  it("prefers the publishable key over the anon key", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "pub");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
    expect(getPublicEnv().supabasePublishableKey).toBe("pub");
  });

  it("throws a descriptive error for an invalid URL", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "not a url");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "pub");
    expect(() => getPublicEnv()).toThrow(/supabaseUrl/);
  });

  it("throws when the key is missing", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
    expect(() => getPublicEnv()).toThrow(/Invalid public environment configuration/);
  });
});

describe("getServerEnv", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "pub");
  });

  it("requires a secret key", () => {
    expect(() => getServerEnv()).toThrow(/supabaseSecretKey/);
  });

  it("accepts the legacy service role key", () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service");
    expect(getServerEnv().supabaseSecretKey).toBe("service");
  });

  it("refuses to run in a browser context", () => {
    vi.stubEnv("SUPABASE_SECRET_KEY", "secret");
    vi.stubGlobal("window", {});
    try {
      expect(() => getServerEnv()).toThrow(/browser context/);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

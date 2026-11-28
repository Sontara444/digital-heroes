import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { escapeHtml, sendTransactionalEmail } from "../lib/services/email";

const EMAIL = { to: "a@example.com", subject: "Hi", html: "<p>Hi</p>", text: "Hi" };

describe("sendTransactionalEmail", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "info").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("logs instead of sending when RESEND_API_KEY is not set", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    const result = await sendTransactionalEmail(EMAIL);
    expect(result).toEqual({ delivered: false, provider: "dev-log" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("posts to Resend with auth header and returns the message id", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("EMAIL_FROM", "Test <t@example.com>");
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ id: "msg_1" }), { status: 200 }));

    const result = await sendTransactionalEmail(EMAIL);

    expect(result).toEqual({ delivered: true, provider: "resend", messageId: "msg_1" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.headers.Authorization).toBe("Bearer re_test");
    expect(JSON.parse(init.body)).toEqual({
      from: "Test <t@example.com>",
      to: ["a@example.com"],
      subject: "Hi",
      html: "<p>Hi</p>",
      text: "Hi",
    });
  });

  it("reports provider errors without throwing", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    fetchMock.mockResolvedValue(new Response("bad sender", { status: 422 }));
    const result = await sendTransactionalEmail(EMAIL);
    expect(result.delivered).toBe(false);
    expect(result.error).toBe("Email provider returned 422: bad sender");
  });

  it("reports network failures without throwing", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    fetchMock.mockRejectedValue(new Error("ECONNRESET"));
    const result = await sendTransactionalEmail(EMAIL);
    expect(result).toMatchObject({ delivered: false, provider: "resend", error: "ECONNRESET" });
  });
});

describe("escapeHtml", () => {
  it("neutralises HTML in user-supplied email content", () => {
    expect(escapeHtml(`<img src=x onerror="alert(1)"> & 'co'`)).toBe(
      "&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; &#39;co&#39;",
    );
  });

  it("handles null/undefined safely", () => {
    expect(escapeHtml(null)).toBe("");
    expect(escapeHtml(undefined)).toBe("");
  });
});

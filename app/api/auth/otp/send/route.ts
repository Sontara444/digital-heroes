import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { clearConflictingSession } from "@/lib/auth/login-session";
import { OTP_LENGTH, SIX_DIGIT_OTP_REGEX, normalizeOtpToken } from "@/lib/auth/otp-code";
import { escapeHtml, sendTransactionalEmail } from "@/lib/services/email";
import {
  RATE_LIMITS,
  checkCooldown,
  createCooldownResponse,
  enforceRateLimit,
  enforceRateLimitByKey,
  markCooldown,
} from "@/lib/security/rate-limit";
import { logUnexpectedAuthError, toSafeAuthError } from "@/lib/security/auth-errors";

const sendOtpSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address."),
});

const OTP_COOLDOWN_SECONDS = 60;
const OTP_COOLDOWN_MS = OTP_COOLDOWN_SECONDS * 1000;

/**
 * Sends a 6-digit passwordless login OTP to a verified, registered email
 * address (`POST /api/auth/otp/send`). Enforces IP limits, 60s resend cooldown,
 * and rejects unverified/pending signup accounts so signup email verification
 * remains strictly separated from OTP login.
 */
export async function POST(request: Request) {
  const ipLimited = await enforceRateLimit(request, RATE_LIMITS.authOtpSend);
  if (ipLimited) return ipLimited;

  try {
    const body = await request.json();
    const parsed = sendOtpSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Please enter a valid email address." },
        { status: 400 },
      );
    }

    const email = parsed.data.email.toLowerCase();
    const admin = createSupabaseAdminClient();

    const { data: profile } = await admin
      .from("profiles")
      .select("id, role, account_status")
      .eq("email", email)
      .maybeSingle<{
        id: string;
        role: "customer" | "admin";
        account_status: "active" | "suspended" | "pending";
      }>();

    if (!profile) {
      return NextResponse.json(
        { error: "No registered account found for this email address. Please sign up first." },
        { status: 404 },
      );
    }

    if (profile.account_status === "suspended") {
      return NextResponse.json(
        { error: "This account has been suspended. Contact support." },
        { status: 403 },
      );
    }

    if (profile.account_status === "pending") {
      return NextResponse.json(
        {
          error:
            "Please verify your email address using your signup verification link before using Email OTP login.",
          requiresEmailVerification: true,
        },
        { status: 403 },
      );
    }

    if (profile.id && typeof admin.auth?.admin?.getUserById === "function") {
      const { data: authData } = await admin.auth.admin.getUserById(profile.id);
      if (authData?.user && !authData.user.email_confirmed_at) {
        return NextResponse.json(
          {
            error:
              "Please verify your email address using your signup verification link before using Email OTP login.",
            requiresEmailVerification: true,
          },
          { status: 403 },
        );
      }
    }

    const emailLimited = await enforceRateLimitByKey(
      `${RATE_LIMITS.authOtpSendEmail.bucket}:${email}`,
      RATE_LIMITS.authOtpSendEmail,
      (secs) =>
        `Too many login code requests for this email. Please wait ${secs} seconds.`,
    );
    if (emailLimited) return emailLimited;

    const cooldownKey = `${RATE_LIMITS.authOtpCooldown.bucket}:${email}`;
    const activeCooldown = checkCooldown(cooldownKey);
    if (activeCooldown.active) {
      return createCooldownResponse(
        activeCooldown.retryAfterSeconds,
        `Please wait ${activeCooldown.retryAfterSeconds} second${activeCooldown.retryAfterSeconds === 1 ? "" : "s"} before requesting another login code.`,
        activeCooldown.expiresAt,
      );
    }

    const supabase = await createSupabaseServerClient();
    // Never keep another account's cookie session active when initiating OTP login for `email`.
    await clearConflictingSession(supabase, email);

    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        shouldCreateUser: false,
      },
    });

    if (!error) {
      markCooldown(cooldownKey, OTP_COOLDOWN_MS);
      return NextResponse.json({
        ok: true,
        email,
        cooldownSeconds: OTP_COOLDOWN_SECONDS,
        deliveryChannel: "supabase",
        message: "We requested a 6-digit login OTP for your email. Check your inbox.",
      });
    }

    const waitMatch = error.message?.match(/only request this after (\d+) seconds?/i);
    const supabaseWaitSeconds = waitMatch?.[1] ? Number(waitMatch[1]) : undefined;
    const isHourlyMailerCap =
      !supabaseWaitSeconds &&
      (error.code === "over_email_send_rate_limit" ||
        (error.message ?? "").toLowerCase().includes("email rate limit exceeded"));

    // Only fall back to admin.generateLink + Resend if Supabase's built-in 2/hr email quota
    // blocked signInWithOtp. Never call signInWithOtp AFTER generateLink (generateLink updates
    // GoTrue's sent_at timestamp and would trigger a false 59s error on the same request).
    if (
      isHourlyMailerCap &&
      process.env.RESEND_API_KEY &&
      typeof admin.auth?.admin?.generateLink === "function"
    ) {
      const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({
        type: "magiclink",
        email,
      });
      const otpCode = normalizeOtpToken(linkData?.properties?.email_otp);

      if (!linkErr && otpCode) {
        if (!SIX_DIGIT_OTP_REGEX.test(otpCode)) {
          console.warn("[auth:otp-send] Generated OTP length mismatch", {
            expectedDigits: OTP_LENGTH,
            actualDigits: otpCode.length,
          });
          return NextResponse.json(
            {
              error: `Login codes must be ${OTP_LENGTH} digits, but Supabase generated a ${otpCode.length}-digit code. Set Email OTP Length to ${OTP_LENGTH} in Supabase Dashboard and try again.`,
            },
            { status: 500 },
          );
        }

        const emailResult = await sendTransactionalEmail({
          to: email,
          subject: "Your Digital Heroes login code",
          text: `Your 6-digit Digital Heroes login code is: ${otpCode}\n\nEnter this code on the login page to sign in. If you did not request this email, you can safely ignore it.`,
          html: `<div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#0f172a;">
            <h2 style="margin:0 0 12px;font-size:20px;">Your login code</h2>
            <p style="margin:0 0 20px;font-size:14px;color:#475569;line-height:1.6;">Enter this 6-digit one-time code to sign in to your Digital Heroes account:</p>
            <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:16px 24px;text-align:center;font-family:monospace;font-size:32px;font-weight:700;letter-spacing:8px;color:#0f172a;">${escapeHtml(otpCode)}</div>
            <p style="margin:20px 0 0;font-size:12px;color:#64748b;">Do not share this code with anyone. If you did not request a login code, you can ignore this email.</p>
          </div>`,
        });

        if (emailResult.delivered) {
          markCooldown(cooldownKey, OTP_COOLDOWN_MS);
          return NextResponse.json({
            ok: true,
            email,
            cooldownSeconds: OTP_COOLDOWN_SECONDS,
            message: "We sent a 6-digit login code to your email.",
          });
        }
        console.warn("[auth:otp-send] Resend fallback delivery failed", {
          error: emailResult.error,
        });
      }
    }

    const safe = toSafeAuthError(
      error,
      {
        message: "Could not send a login code right now. Please try again shortly.",
        status: 400,
      },
      "otp-send",
    );
    if (supabaseWaitSeconds && supabaseWaitSeconds > 0) {
      return createCooldownResponse(supabaseWaitSeconds, safe.message);
    }
    return NextResponse.json({ error: safe.message }, { status: safe.status });
  } catch (err) {
    const safe = logUnexpectedAuthError("otp-send", err);
    return NextResponse.json({ error: safe.message }, { status: safe.status });
  }
}

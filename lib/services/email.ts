/**
 * Transactional Email Service Foundation (PRD §13).
 * Used across the platform for order updates, proof status changes, and completion alerts.
 *
 * When `RESEND_API_KEY` is configured, emails dispatch via Resend's REST API.
 * Otherwise, emails are safely logged on the server so local development remains unblocked.
 */

/**
 * Escapes user-supplied text (names, design titles, revision notes, gateway
 * messages) before interpolating it into email HTML templates.
 */
export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export interface TransactionalEmailInput {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

export interface TransactionalEmailResult {
  delivered: boolean;
  provider: "resend" | "dev-log";
  messageId?: string;
  error?: string;
}

export async function sendTransactionalEmail(
  input: TransactionalEmailInput,
): Promise<TransactionalEmailResult> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM ?? "Digital Heroes <noreply@digitalheroes.co.in>";

  if (!apiKey) {
    console.info("[email:dev-log]", {
      from,
      to: input.to,
      subject: input.subject,
    });
    return {
      delivered: false,
      provider: "dev-log",
    };
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [input.to],
        subject: input.subject,
        html: input.html,
        text: input.text,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      return {
        delivered: false,
        provider: "resend",
        error: `Email provider returned ${response.status}: ${errorText}`,
      };
    }

    const payload = (await response.json()) as { id?: string };
    return {
      delivered: true,
      provider: "resend",
      messageId: payload.id,
    };
  } catch (err) {
    return {
      delivered: false,
      provider: "resend",
      error: err instanceof Error ? err.message : "Unknown email dispatch error",
    };
  }
}

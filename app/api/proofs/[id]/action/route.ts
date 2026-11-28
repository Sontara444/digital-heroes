import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthorizedApiSession } from "@/lib/auth/session";
import { RATE_LIMITS, enforceRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { escapeHtml, sendTransactionalEmail } from "@/lib/services/email";

const actionSchema = z.object({
  action: z.enum(["approve", "request_changes"]),
  notes: z.string().max(500).optional(),
});

/**
 * Approves a proof version (unlocking the approval gate) OR requests changes (PRD §08).
 * Writes an immutable audit entry in `proof_approval_logs`.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const limited = await enforceRateLimit(request, RATE_LIMITS.proofsAction);
  if (limited) return limited;

  const session = await getAuthorizedApiSession(["customer", "admin"]);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    if (!z.string().uuid().safeParse(id).success) {
      return NextResponse.json({ error: "Proof not found." }, { status: 404 });
    }
    const body = await request.json();
    const parsed = actionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid proof action payload." },
        { status: 400 },
      );
    }

    const supabase = await createSupabaseServerClient();
    const { data: proof, error: fetchErr } = await supabase
      .from("proofs")
      .select("id, user_id, saved_design_id, version_number, version_label, status")
      .eq("id", id)
      .single();

    if (fetchErr || !proof) {
      return NextResponse.json({ error: "Proof not found." }, { status: 404 });
    }

    if (proof.user_id !== session.userId && session.profile.role !== "admin") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (parsed.data.action === "request_changes" && !parsed.data.notes?.trim()) {
      return NextResponse.json(
        { error: "Please include revision notes describing the requested changes." },
        { status: 400 },
      );
    }

    const nextStatus =
      parsed.data.action === "approve" ? "approved" : "changes_requested";
    const nowIso = new Date().toISOString();

    // Writes use the service role after the ownership check above: customers have
    // read-only RLS on `proofs` and `proof_approval_logs` (migration 0006).
    const admin = createSupabaseAdminClient();

    const { data: updatedProof, error: updateErr } = await admin
      .from("proofs")
      .update({
        status: nextStatus,
        revision_notes: parsed.data.notes?.trim() ?? null,
        approved_by: parsed.data.action === "approve" ? session.userId : null,
        approved_at: parsed.data.action === "approve" ? nowIso : null,
      })
      .eq("id", proof.id)
      .select("*")
      .single();

    if (updateErr || !updatedProof) {
      return NextResponse.json(
        { error: updateErr?.message ?? "Failed to update proof status." },
        { status: 400 },
      );
    }

    await admin.from("proof_approval_logs").insert({
      proof_id: proof.id,
      version_number: proof.version_number,
      user_id: session.userId,
      action:
        parsed.data.action === "approve" ? "approved" : "requested_changes",
      notes: parsed.data.notes?.trim() ?? null,
      acted_at: nowIso,
    });

    await sendTransactionalEmail({
      to: session.email,
      subject:
        parsed.data.action === "approve"
          ? `Proof ${proof.version_label} approved — ready for checkout & production`
          : `Revision requested on Proof ${proof.version_label}`,
      html:
        parsed.data.action === "approve"
          ? `<p>You approved Proof <strong>${proof.version_label}</strong>. Print-ready output unlocks upon checkout.</p>`
          : `<p>Revision notes logged for Proof <strong>${proof.version_label}</strong>: ${escapeHtml(parsed.data.notes ?? "")}</p>`,
    });

    return NextResponse.json({ proof: updatedProof });
  } catch {
    return NextResponse.json(
      { error: "Unexpected error updating proof." },
      { status: 500 },
    );
  }
}

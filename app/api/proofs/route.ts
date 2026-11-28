import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthorizedApiSession } from "@/lib/auth/session";
import { RATE_LIMITS, enforceRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { renderDesignToSvg } from "@/lib/domain/svg-renderer";
import { escapeHtml, sendTransactionalEmail } from "@/lib/services/email";
import type { DesignDocumentState } from "@/types/domain";

const createProofSchema = z.object({
  savedDesignId: z.string().uuid(),
});

/**
 * Creates a new versioned proof (v1, v2, ...) for a saved design (PRD §08).
 */
export async function POST(request: Request) {
  const limited = await enforceRateLimit(request, RATE_LIMITS.proofsCreate);
  if (limited) return limited;

  const session = await getAuthorizedApiSession(["customer", "admin"]);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = createProofSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Valid savedDesignId is required." },
        { status: 400 },
      );
    }

    const supabase = await createSupabaseServerClient();
    const { data: design, error: designErr } = await supabase
      .from("saved_designs")
      .select("id, user_id, title, design_state")
      .eq("id", parsed.data.savedDesignId)
      .single();

    if (designErr || !design) {
      return NextResponse.json({ error: "Saved design not found." }, { status: 404 });
    }

    if (design.user_id !== session.userId && session.profile.role !== "admin") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Proof writes go through the service role: customers have read-only RLS on
    // `proofs` and `proof_approval_logs` so the approval gate cannot be bypassed.
    const admin = createSupabaseAdminClient();

    const { data: existingProofs } = await admin
      .from("proofs")
      .select("version_number")
      .eq("saved_design_id", design.id)
      .order("version_number", { ascending: false })
      .limit(1);

    const nextVersion = (existingProofs?.[0]?.version_number ?? 0) + 1;
    const versionLabel = `v${nextVersion}`;

    const designState = design.design_state as DesignDocumentState;
    const previewSvg = renderDesignToSvg(designState, {
      includeBleed: false,
      showPrintGuides: false,
      variableRow: designState.csvMerge?.sampleRows?.[0],
      columnMapping: designState.csvMerge?.columnMapping,
    });

    const { data: proof, error: proofErr } = await admin
      .from("proofs")
      .insert({
        saved_design_id: design.id,
        user_id: design.user_id,
        version_number: nextVersion,
        version_label: versionLabel,
        preview_svg: previewSvg,
        // Immutable snapshot: print files are rendered from exactly this state.
        design_state: designState,
        status: "pending_review",
      })
      .select(
        "id, saved_design_id, version_number, version_label, status, preview_svg, created_at",
      )
      .single();

    if (proofErr || !proof) {
      return NextResponse.json(
        { error: proofErr?.message ?? "Failed to create proof." },
        { status: 400 },
      );
    }

    await admin.from("proof_approval_logs").insert({
      proof_id: proof.id,
      version_number: nextVersion,
      user_id: session.userId,
      action: "submitted",
      notes: `Generated proof ${versionLabel} for ${design.title}`,
    });

    await sendTransactionalEmail({
      to: session.email,
      subject: `Proof ${versionLabel} ready for review — ${design.title}`,
      html: `<p>Your proof <strong>${versionLabel}</strong> for <strong>${escapeHtml(design.title)}</strong> is ready to review and approve.</p>`,
    });

    return NextResponse.json({ proof });
  } catch {
    return NextResponse.json(
      { error: "Unexpected error generating proof." },
      { status: 500 },
    );
  }
}

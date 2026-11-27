import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthorizedApiSession } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { sendTransactionalEmail } from "@/lib/services/email";

const stageUpdateSchema = z.object({
  pipelineStage: z
    .enum(["QUOTE", "ORDER", "ARTWORK", "PROOF", "PRODUCTION", "COMPLETED"])
    .optional(),
  isArchived: z.boolean().optional(),
  notes: z.string().max(400).optional(),
});

/**
 * Admin-only pipeline advancement & archive endpoint (PRD §03, §11, §13).
 */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ orderId: string }> },
) {
  const adminSession = await getAuthorizedApiSession(["admin"]);
  if (!adminSession) {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  try {
    const { orderId } = await context.params;
    const body = await request.json();
    const parsed = stageUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid update payload." }, { status: 400 });
    }

    const admin = createSupabaseAdminClient();
    const { data: order, error: fetchErr } = await admin
      .from("orders")
      .select("id, order_number, user_id, pipeline_stage, is_archived")
      .eq("id", orderId)
      .single();

    if (fetchErr || !order) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }

    const updatePayload: Record<string, unknown> = {};
    if (parsed.data.pipelineStage) {
      updatePayload.pipeline_stage = parsed.data.pipelineStage;
    }
    if (typeof parsed.data.isArchived === "boolean") {
      updatePayload.is_archived = parsed.data.isArchived;
    }

    const { data: updated, error: updateErr } = await admin
      .from("orders")
      .update(updatePayload)
      .eq("id", order.id)
      .select("*")
      .single();

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 400 });
    }

    if (
      parsed.data.pipelineStage &&
      parsed.data.pipelineStage !== order.pipeline_stage
    ) {
      await admin.from("order_status_history").insert({
        order_id: order.id,
        from_stage: order.pipeline_stage,
        to_stage: parsed.data.pipelineStage,
        changed_by: adminSession.userId,
        notes: parsed.data.notes ?? `Pipeline moved to ${parsed.data.pipelineStage}`,
      });

      const { data: customer } = await admin
        .from("profiles")
        .select("email")
        .eq("id", order.user_id)
        .single<{ email: string }>();

      if (customer?.email) {
        await sendTransactionalEmail({
          to: customer.email,
          subject: `Order ${order.order_number} Update: ${parsed.data.pipelineStage}`,
          html: `<p>Your order <strong>${order.order_number}</strong> has moved to stage: <strong>${parsed.data.pipelineStage}</strong>.</p>`,
        });
      }
    }

    return NextResponse.json({ order: updated });
  } catch {
    return NextResponse.json(
      { error: "Failed to update order pipeline." },
      { status: 500 },
    );
  }
}

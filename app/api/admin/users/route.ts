import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthorizedApiSession } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const updateUserSchema = z.object({
  userId: z.string().uuid(),
  role: z.enum(["customer", "admin"]).optional(),
  accountStatus: z.enum(["active", "suspended", "pending"]).optional(),
});

/**
 * Admin User Management API (PRD §03, §15).
 */
export async function PATCH(request: Request) {
  const adminSession = await getAuthorizedApiSession(["admin"]);
  if (!adminSession) {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  try {
    const body = await request.json();
    const parsed = updateUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid user update payload." }, { status: 400 });
    }

    if (parsed.data.userId === adminSession.userId && parsed.data.role === "customer") {
      return NextResponse.json(
        { error: "Cannot demote your own active administrator account." },
        { status: 400 },
      );
    }

    const admin = createSupabaseAdminClient();
    const patch: Record<string, unknown> = {};
    if (parsed.data.role) patch.role = parsed.data.role;
    if (parsed.data.accountStatus) patch.account_status = parsed.data.accountStatus;

    const { data, error } = await admin
      .from("profiles")
      .update(patch)
      .eq("id", parsed.data.userId)
      .select("id, email, full_name, role, account_status")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ user: data });
  } catch {
    return NextResponse.json(
      { error: "Failed to update user." },
      { status: 500 },
    );
  }
}

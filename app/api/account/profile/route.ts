import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthorizedApiSession } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  phone: z.string().trim().max(30).optional().nullable(),
});

/**
 * Allows signed-in verified customers to update only their own non-privileged profile fields.
 */
export async function PATCH(request: Request) {
  const session = await getAuthorizedApiSession(["customer", "admin"]);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = updateProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid profile data." },
        { status: 400 },
      );
    }

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("profiles")
      .update({
        full_name: parsed.data.fullName,
        phone: parsed.data.phone || null,
      })
      .eq("id", session.userId)
      .select("id, email, full_name, phone, role, account_status")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ profile: data });
  } catch {
    return NextResponse.json(
      { error: "Unable to update profile." },
      { status: 500 },
    );
  }
}

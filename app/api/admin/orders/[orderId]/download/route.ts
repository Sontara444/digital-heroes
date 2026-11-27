import { NextResponse } from "next/server";
import JSZip from "jszip";
import { getAuthorizedApiSession } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Admin-only Production Print File Download Endpoint (PRD §07, §08, §10, §11).
 * Packages all high-res PDFs, PNGs, and per-row CSV output files under
 * `OrderID_ProductType_Date_Output/` as a single ZIP archive.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ orderId: string }> },
) {
  const adminSession = await getAuthorizedApiSession(["admin"]);
  if (!adminSession) {
    return NextResponse.json(
      { error: "Forbidden: Production files are restricted to administrators." },
      { status: 403 },
    );
  }

  try {
    const { orderId } = await context.params;
    const admin = createSupabaseAdminClient();

    const { data: order } = await admin
      .from("orders")
      .select("id, order_number, files_unlocked")
      .eq("id", orderId)
      .single();

    if (!order) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }

    if (!order.files_unlocked) {
      return NextResponse.json(
        { error: "Approval gate locked: proof has not been approved for this order." },
        { status: 409 },
      );
    }

    const { data: jobs } = await admin
      .from("print_jobs")
      .select("id, output_directory, status")
      .eq("order_id", order.id);

    const readyJobs = (jobs ?? []).filter((j) => j.status === "ready");
    if (readyJobs.length === 0) {
      return NextResponse.json(
        { error: "No ready print jobs found for this order." },
        { status: 404 },
      );
    }

    const { data: files } = await admin
      .from("print_files")
      .select("print_job_id, file_name, storage_path")
      .in(
        "print_job_id",
        readyJobs.map((j) => j.id),
      );

    if (!files || files.length === 0) {
      return NextResponse.json(
        { error: "No generated print files found." },
        { status: 404 },
      );
    }

    const zip = new JSZip();
    const rootDirName = readyJobs[0].output_directory;
    const folder = zip.folder(rootDirName) ?? zip;

    for (const file of files) {
      const { data: blob, error: dlErr } = await admin.storage
        .from("print-outputs")
        .download(file.storage_path);
      if (!dlErr && blob) {
        const buffer = Buffer.from(await blob.arrayBuffer());
        folder.file(file.file_name, buffer);
      }
    }

    const zipBuffer = await zip.generateAsync({ type: "nodebuffer" });

    return new NextResponse(new Uint8Array(zipBuffer), {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${rootDirName}.zip"`,
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to package production files." },
      { status: 500 },
    );
  }
}

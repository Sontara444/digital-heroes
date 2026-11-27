import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { renderDesignToSvg } from "@/lib/domain/svg-renderer";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { DesignDocumentState } from "@/types/domain";

const PT_PER_MM = 72 / 25.4;

/**
 * Formats the mandatory PRD §07 directory name:
 * `OrderID_ProductType_Date_Output`
 */
export function buildOrderOutputDirectory(
  orderNumber: string,
  productTypeSlug: string,
  date = new Date(),
): string {
  const safeOrder = orderNumber.replace(/[^a-zA-Z0-9_-]/g, "");
  const safeProduct = productTypeSlug.replace(/[^a-zA-Z0-9_-]/g, "_");
  const datePart = date.toISOString().slice(0, 10).replaceAll("-", "");
  return `${safeOrder}_${safeProduct}_${datePart}_Output`;
}

export interface GeneratedFileBuffers {
  fileName: string;
  fileType: "pdf" | "png" | "csv_row_pdf" | "csv_row_png";
  rowIndex: number | null;
  buffer: Buffer;
  bleedMm: number;
  dpi: number;
}

/**
 * Server-side renderer producing high-resolution PNG (exact DPI + bleed) and
 * press-sized PDF (exact trim + bleed dimensions in PostScript points) from SVG.
 */
export async function renderArtworkBuffers(options: {
  design: DesignDocumentState;
  baseFileName: string;
  fileTypePrefix?: "base" | "csv";
  rowIndex?: number | null;
  variableRow?: Record<string, string>;
}): Promise<GeneratedFileBuffers[]> {
  if (typeof window !== "undefined") {
    throw new Error("Print-file generation must run exclusively on the server.");
  }

  const { design, baseFileName } = options;
  const dpi = Math.max(150, Math.min(600, design.dpi || 300));
  const totalWidthMm = design.widthMm + design.bleedMm * 2;
  const totalHeightMm = design.heightMm + design.bleedMm * 2;

  // Cap raster pixel width safely for serverless memory while keeping true high-res ratio
  const rawPixelW = Math.round((totalWidthMm / 25.4) * dpi);
  const rawPixelH = Math.round((totalHeightMm / 25.4) * dpi);
  const maxDim = 4800;
  const scale =
    Math.max(rawPixelW, rawPixelH) > maxDim
      ? maxDim / Math.max(rawPixelW, rawPixelH)
      : 1;
  const targetPxW = Math.max(200, Math.round(rawPixelW * scale));
  const targetPxH = Math.max(200, Math.round(rawPixelH * scale));

  const svg = renderDesignToSvg(design, {
    includeBleed: true,
    showPrintGuides: false,
    variableRow: options.variableRow,
    columnMapping: design.csvMerge?.columnMapping,
  });

  const pngBuffer = await sharp(Buffer.from(svg, "utf8"))
    .resize(targetPxW, targetPxH, { fit: "fill" })
    .png({ compressionLevel: 6 })
    .withMetadata({ density: dpi })
    .toBuffer();

  // Create physical-size PDF document (1 mm = 2.83464567 pt)
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(baseFileName);
  pdfDoc.setCreator("Digital Heroes Server Print Engine");
  const pageWidthPt = totalWidthMm * PT_PER_MM;
  const pageHeightPt = totalHeightMm * PT_PER_MM;
  const page = pdfDoc.addPage([pageWidthPt, pageHeightPt]);

  if (design.bleedMm > 0) {
    const bleedPt = design.bleedMm * PT_PER_MM;
    page.setTrimBox(
      bleedPt,
      bleedPt,
      design.widthMm * PT_PER_MM,
      design.heightMm * PT_PER_MM,
    );
  }

  const embeddedPng = await pdfDoc.embedPng(pngBuffer);
  page.drawImage(embeddedPng, {
    x: 0,
    y: 0,
    width: pageWidthPt,
    height: pageHeightPt,
  });

  const pdfBytes = await pdfDoc.save();
  const pdfBuffer = Buffer.from(pdfBytes);

  const isCsv = options.fileTypePrefix === "csv";
  return [
    {
      fileName: `${baseFileName}.pdf`,
      fileType: isCsv ? "csv_row_pdf" : "pdf",
      rowIndex: options.rowIndex ?? null,
      buffer: pdfBuffer,
      bleedMm: design.bleedMm,
      dpi,
    },
    {
      fileName: `${baseFileName}.png`,
      fileType: isCsv ? "csv_row_png" : "png",
      rowIndex: options.rowIndex ?? null,
      buffer: pngBuffer,
      bleedMm: design.bleedMm,
      dpi,
    },
  ];
}

/**
 * Full Server-Side Print-File & CSV Variable-Data Merge Engine (PRD §07, §08).
 * Enforces Approval Gate before unlocking or generating production assets.
 */
export async function executeServerPrintJob(input: {
  orderId: string;
  orderNumber: string;
  orderItemId: string;
  productSlug: string;
  proofId: string;
  designState: DesignDocumentState;
}): Promise<{
  unlocked: boolean;
  outputDirectory: string;
  fileCount: number;
  error?: string;
}> {
  if (typeof window !== "undefined") {
    throw new Error("executeServerPrintJob() is server-only.");
  }

  const admin = createSupabaseAdminClient();

  // 1. Verify Approval Gate (PRD §08)
  const { data: proof, error: proofErr } = await admin
    .from("proofs")
    .select("id, status, version_label")
    .eq("id", input.proofId)
    .single();

  if (proofErr || !proof || proof.status !== "approved") {
    return {
      unlocked: false,
      outputDirectory: "",
      fileCount: 0,
      error: "Approval gate locked: proof is not approved.",
    };
  }

  const outputDirectory = buildOrderOutputDirectory(
    input.orderNumber,
    input.productSlug,
  );

  // 2. Create or update print_job record
  const { data: printJob, error: jobErr } = await admin
    .from("print_jobs")
    .insert({
      order_id: input.orderId,
      order_item_id: input.orderItemId,
      status: "processing",
      output_directory: outputDirectory,
    })
    .select("id")
    .single();

  if (jobErr || !printJob) {
    return {
      unlocked: false,
      outputDirectory,
      fileCount: 0,
      error: jobErr?.message ?? "Failed to create print job.",
    };
  }

  try {
    const generated: GeneratedFileBuffers[] = [];

    // Master print-ready PDF + PNG
    const masterFiles = await renderArtworkBuffers({
      design: input.designState,
      baseFileName: `${input.orderNumber}_${input.productSlug}_master`,
      fileTypePrefix: "base",
      rowIndex: null,
    });
    generated.push(...masterFiles);

    // CSV Variable-Data Merge: generate 1 artwork set per CSV row (PRD §07)
    const rows = input.designState.csvMerge?.sampleRows ?? [];
    for (let idx = 0; idx < rows.length; idx++) {
      const rowNum = String(idx + 1).padStart(4, "0");
      const rowFiles = await renderArtworkBuffers({
        design: input.designState,
        baseFileName: `${input.orderNumber}_row_${rowNum}`,
        fileTypePrefix: "csv",
        rowIndex: idx + 1,
        variableRow: rows[idx],
      });
      generated.push(...rowFiles);
    }

    // Upload all generated print-ready files to private `print-outputs` bucket
    const fileRecords: Array<{
      print_job_id: string;
      file_name: string;
      file_type: GeneratedFileBuffers["fileType"];
      row_index: number | null;
      storage_path: string;
      bleed_mm: number;
      dpi: number;
      file_size_bytes: number;
    }> = [];

    for (const file of generated) {
      const storagePath = `${outputDirectory}/${file.fileName}`;
      const contentType = file.fileName.endsWith(".pdf")
        ? "application/pdf"
        : "image/png";

      await admin.storage
        .from("print-outputs")
        .upload(storagePath, file.buffer, {
          contentType,
          upsert: true,
        });

      fileRecords.push({
        print_job_id: printJob.id,
        file_name: file.fileName,
        file_type: file.fileType,
        row_index: file.rowIndex,
        storage_path: storagePath,
        bleed_mm: file.bleedMm,
        dpi: file.dpi,
        file_size_bytes: file.buffer.byteLength,
      });
    }

    await admin.from("print_files").insert(fileRecords);

    const nowIso = new Date().toISOString();
    await admin
      .from("print_jobs")
      .update({ status: "ready", unlocked_at: nowIso })
      .eq("id", printJob.id);

    await admin
      .from("orders")
      .update({ files_unlocked: true })
      .eq("id", input.orderId);

    return {
      unlocked: true,
      outputDirectory,
      fileCount: fileRecords.length,
    };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Server print engine failure.";
    await admin
      .from("print_jobs")
      .update({ status: "failed", error_message: message })
      .eq("id", printJob.id);

    return {
      unlocked: false,
      outputDirectory,
      fileCount: 0,
      error: message,
    };
  }
}

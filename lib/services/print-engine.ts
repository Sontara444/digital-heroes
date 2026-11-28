import Papa from "papaparse";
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

function computeTargetPixels(design: DesignDocumentState) {
  const dpi = Math.max(150, Math.min(600, design.dpi || 300));
  const totalWidthMm = design.widthMm + design.bleedMm * 2;
  const totalHeightMm = design.heightMm + design.bleedMm * 2;
  const rawPixelW = Math.round((totalWidthMm / 25.4) * dpi);
  const rawPixelH = Math.round((totalHeightMm / 25.4) * dpi);
  const maxDim = 4800;
  const scale =
    Math.max(rawPixelW, rawPixelH) > maxDim
      ? maxDim / Math.max(rawPixelW, rawPixelH)
      : 1;
  return {
    dpi,
    totalWidthMm,
    totalHeightMm,
    targetPxW: Math.max(200, Math.round(rawPixelW * scale)),
    targetPxH: Math.max(200, Math.round(rawPixelH * scale)),
  };
}

async function wrapPngInPressPdf(options: {
  pngBuffer: Buffer;
  title: string;
  widthMm: number;
  heightMm: number;
  bleedMm: number;
}): Promise<Buffer> {
  const totalWidthMm = options.widthMm + options.bleedMm * 2;
  const totalHeightMm = options.heightMm + options.bleedMm * 2;

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(options.title);
  pdfDoc.setCreator("Digital Heroes Server Print Engine");
  const pageWidthPt = totalWidthMm * PT_PER_MM;
  const pageHeightPt = totalHeightMm * PT_PER_MM;
  const page = pdfDoc.addPage([pageWidthPt, pageHeightPt]);

  if (options.bleedMm > 0) {
    const bleedPt = options.bleedMm * PT_PER_MM;
    page.setTrimBox(
      bleedPt,
      bleedPt,
      options.widthMm * PT_PER_MM,
      options.heightMm * PT_PER_MM,
    );
  }

  const embeddedPng = await pdfDoc.embedPng(options.pngBuffer);
  page.drawImage(embeddedPng, {
    x: 0,
    y: 0,
    width: pageWidthPt,
    height: pageHeightPt,
  });

  const pdfBytes = await pdfDoc.save();
  return Buffer.from(pdfBytes);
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
  const { dpi, targetPxW, targetPxH } = computeTargetPixels(design);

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

  const pdfBuffer = await wrapPngInPressPdf({
    pngBuffer,
    title: baseFileName,
    widthMm: design.widthMm,
    heightMm: design.heightMm,
    bleedMm: design.bleedMm,
  });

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
 * Produces master print files when customer uploaded finished artwork (PDF/SVG/AI/PNG)
 * directly from `design-uploads` storage rather than building layers in-browser.
 */
async function buildUploadedArtworkOutputs(options: {
  admin: ReturnType<typeof createSupabaseAdminClient>;
  design: DesignDocumentState;
  baseFileName: string;
}): Promise<GeneratedFileBuffers[]> {
  const { admin, design, baseFileName } = options;
  const uploaded = design.uploadedArtwork;
  if (!uploaded?.storagePath) {
    return renderArtworkBuffers({ design, baseFileName, fileTypePrefix: "base" });
  }

  const { data: blob, error: dlErr } = await admin.storage
    .from("design-uploads")
    .download(uploaded.storagePath);

  if (dlErr || !blob) {
    throw new Error(
      `Failed to download uploaded artwork from storage: ${dlErr?.message ?? "Missing file"}`,
    );
  }

  const rawBuffer = Buffer.from(await blob.arrayBuffer());
  const { dpi, targetPxW, targetPxH } = computeTargetPixels(design);

  if (uploaded.fileFormat === "png" || uploaded.fileFormat === "svg") {
    const pngBuffer = await sharp(rawBuffer)
      .resize(targetPxW, targetPxH, { fit: "contain", background: design.backgroundColorHex || "#FFFFFF" })
      .png({ compressionLevel: 6 })
      .withMetadata({ density: dpi })
      .toBuffer();

    const pdfBuffer = await wrapPngInPressPdf({
      pngBuffer,
      title: baseFileName,
      widthMm: design.widthMm,
      heightMm: design.heightMm,
      bleedMm: design.bleedMm,
    });

    return [
      {
        fileName: `${baseFileName}.pdf`,
        fileType: "pdf",
        rowIndex: null,
        buffer: pdfBuffer,
        bleedMm: design.bleedMm,
        dpi,
      },
      {
        fileName: `${baseFileName}.png`,
        fileType: "png",
        rowIndex: null,
        buffer: pngBuffer,
        bleedMm: design.bleedMm,
        dpi,
      },
    ];
  }

  // Original PDF or Adobe Illustrator (.ai) press file passed directly to print output
  const companionBuffers = await renderArtworkBuffers({
    design,
    baseFileName: `${baseFileName}_spec_sheet`,
    fileTypePrefix: "base",
  });
  const specPng = companionBuffers.find((f) => f.fileType === "png");

  const results: GeneratedFileBuffers[] = [
    {
      fileName: `${baseFileName}.${uploaded.fileFormat}`,
      fileType: "pdf",
      rowIndex: null,
      buffer: rawBuffer,
      bleedMm: design.bleedMm,
      dpi,
    },
  ];
  if (specPng) {
    results.push({ ...specPng, fileName: `${baseFileName}_preview.png` });
  }
  return results;
}

/**
 * Hydrates full-resolution logos from `design-uploads` when `logoStoragePath` is set
 * and loads full CSV datasets (>200 rows) from `csv-datasets` storage.
 */
async function hydrateDesignForPrint(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  design: DesignDocumentState,
): Promise<{
  hydratedDesign: DesignDocumentState;
  csvRows: Array<Record<string, string>>;
}> {
  const hydratedElements = await Promise.all(
    (design.elements ?? []).map(async (el) => {
      if (el.kind === "logo" && el.logoStoragePath) {
        const { data: blob, error } = await admin.storage
          .from("design-uploads")
          .download(el.logoStoragePath);
        if (!error && blob) {
          const buf = Buffer.from(await blob.arrayBuffer());
          const ext = el.logoStoragePath.toLowerCase().split(".").pop();
          const mime =
            ext === "svg"
              ? "image/svg+xml"
              : ext === "jpg" || ext === "jpeg"
                ? "image/jpeg"
                : "image/png";
          return {
            ...el,
            logoDataUrl: `data:${mime};base64,${buf.toString("base64")}`,
          };
        }
      }
      return el;
    }),
  );

  let csvRows = design.csvMerge?.sampleRows ?? [];
  const csvPath = design.csvMerge?.storagePath;
  if (csvPath && !csvPath.startsWith("sample/") && !csvPath.startsWith("local/")) {
    const { data: csvBlob, error: csvErr } = await admin.storage
      .from("csv-datasets")
      .download(csvPath);
    if (csvErr || !csvBlob) {
      throw new Error(
        `Failed to load full CSV dataset: ${csvErr?.message ?? "Missing CSV"}`,
      );
    }
    const csvText = Buffer.from(await csvBlob.arrayBuffer()).toString("utf8");
    const parsed = Papa.parse<Record<string, string>>(csvText, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (h) => h.trim(),
    });
    if (parsed.data.length > 0) {
      csvRows = parsed.data;
    }
  }

  return {
    hydratedDesign: { ...design, elements: hydratedElements },
    csvRows,
  };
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
  /** Legacy fallback only — the approved proof's own snapshot always takes precedence. */
  designState?: DesignDocumentState | null;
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
    .select("id, status, version_label, design_state")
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

  // "What is approved matches what is printed" (PRD §06): always render from the
  // immutable snapshot stored on the approved proof. The live saved design is only
  // a fallback for legacy proofs created before snapshots existed.
  const approvedDesignState =
    (proof.design_state as DesignDocumentState | null) ?? input.designState;
  if (!approvedDesignState) {
    return {
      unlocked: false,
      outputDirectory: "",
      fileCount: 0,
      error: "Approved proof has no design snapshot to print from.",
    };
  }

  const outputDirectory = buildOrderOutputDirectory(
    input.orderNumber,
    input.productSlug,
  );

  // 2. Create print_job record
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
    const { hydratedDesign, csvRows } = await hydrateDesignForPrint(
      admin,
      approvedDesignState,
    );

    const generated: GeneratedFileBuffers[] = [];
    const baseName = `${input.orderNumber}_${input.productSlug}_master`;

    // Master output (finished uploaded artwork OR in-browser designer output)
    if (hydratedDesign.mode === "upload" && hydratedDesign.uploadedArtwork) {
      const uploadedFiles = await buildUploadedArtworkOutputs({
        admin,
        design: hydratedDesign,
        baseFileName: baseName,
      });
      generated.push(...uploadedFiles);
    } else {
      const masterFiles = await renderArtworkBuffers({
        design: hydratedDesign,
        baseFileName: baseName,
        fileTypePrefix: "base",
        rowIndex: null,
      });
      generated.push(...masterFiles);
    }

    // Full CSV Variable-Data Merge: 1 PDF + 1 PNG per row (PRD §07)
    for (let idx = 0; idx < csvRows.length; idx++) {
      const rowNum = String(idx + 1).padStart(4, "0");
      const rowFiles = await renderArtworkBuffers({
        design: hydratedDesign,
        baseFileName: `${input.orderNumber}_row_${rowNum}`,
        fileTypePrefix: "csv",
        rowIndex: idx + 1,
        variableRow: csvRows[idx],
      });
      generated.push(...rowFiles);
    }

    // Upload all generated print-ready files to private `print-outputs` bucket with error checks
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
      const contentType = file.fileName.endsWith(".png")
        ? "image/png"
        : "application/pdf";

      const { error: uploadErr } = await admin.storage
        .from("print-outputs")
        .upload(storagePath, file.buffer, {
          contentType,
          upsert: true,
        });

      if (uploadErr) {
        throw new Error(
          `Print storage upload failed for ${file.fileName}: ${uploadErr.message}`,
        );
      }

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

    const { error: insertFilesErr } = await admin
      .from("print_files")
      .insert(fileRecords);

    if (insertFilesErr) {
      throw new Error(`Failed to record print files: ${insertFilesErr.message}`);
    }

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

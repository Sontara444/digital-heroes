import { NextResponse } from "next/server";
import Papa from "papaparse";
import sharp from "sharp";
import { getAuthorizedApiSession } from "@/lib/auth/session";
import { RATE_LIMITS, enforceRateLimit } from "@/lib/security/rate-limit";
import { rejectOversizedBody } from "@/lib/security/request-guards";
import { containsActiveSvgContent } from "@/lib/security/svg-safety";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const ALLOWED_ARTWORK_EXTS = new Set(["pdf", "svg", "ai", "png"]);
const ARTWORK_MIME_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  svg: "image/svg+xml",
  ai: "application/postscript",
  png: "image/png",
};
const ALLOWED_LOGO_EXTS = new Set(["png", "svg", "jpg", "jpeg", "webp"]);
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
// Allows for multipart boundaries and the small `kind` field on top of the file.
const MAX_REQUEST_BYTES = MAX_UPLOAD_BYTES + 1024 * 1024;

function getExtension(fileName: string): string {
  const parts = fileName.toLowerCase().split(".");
  return parts.length > 1 ? parts[parts.length - 1] : "";
}

/**
 * Handles finished artwork uploads (PDF/SVG/AI/PNG), logos, and CSV variable-data files (PRD §06, §07).
 * Checks and surfaces storage upload errors explicitly, and stores full-res logos in object storage
 * while returning a lightweight preview thumbnail for the browser canvas.
 */
export async function POST(request: Request) {
  const limited = await enforceRateLimit(request, RATE_LIMITS.assetsUpload);
  if (limited) return limited;

  // Reject oversized uploads before formData() buffers the whole body.
  const tooLarge = rejectOversizedBody(request, MAX_REQUEST_BYTES);
  if (tooLarge) return tooLarge;

  const session = await getAuthorizedApiSession(["customer", "admin"]);
  if (!session) {
    return NextResponse.json(
      { error: "Please sign in to upload artwork or CSV files." },
      { status: 401 },
    );
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const kind = String(formData.get("kind") ?? "finished_artwork");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No file uploaded." }, { status: 400 });
    }

    if (file.size === 0 || file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "File size must be between 1 byte and 25 MB." },
        { status: 400 },
      );
    }

    const ext = getExtension(file.name);
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");

    if (ext === "svg" && containsActiveSvgContent(buffer)) {
      return NextResponse.json(
        {
          error:
            "This SVG contains scripts or embedded content that can't be printed. Please export a plain SVG or a PDF.",
        },
        { status: 400 },
      );
    }
    const admin = createSupabaseAdminClient();

    if (kind === "csv_data") {
      if (ext !== "csv") {
        return NextResponse.json(
          { error: "Variable-data upload requires a .csv file." },
          { status: 400 },
        );
      }

      const csvText = buffer.toString("utf8");
      const parsed = Papa.parse<Record<string, string>>(csvText, {
        header: true,
        skipEmptyLines: true,
        transformHeader: (h) => h.trim(),
      });

      if (parsed.errors.length > 0 && parsed.data.length === 0) {
        return NextResponse.json(
          { error: `Invalid CSV format: ${parsed.errors[0].message}` },
          { status: 400 },
        );
      }

      const headers = parsed.meta.fields ?? [];
      if (headers.length === 0 || parsed.data.length === 0) {
        return NextResponse.json(
          { error: "CSV file must contain a header row and at least 1 data row." },
          { status: 400 },
        );
      }

      const storagePath = `${session.userId}/${Date.now()}_${safeName}`;
      const { error: uploadErr } = await admin.storage
        .from("csv-datasets")
        .upload(storagePath, buffer, { contentType: "text/csv", upsert: true });

      if (uploadErr) {
        return NextResponse.json(
          { error: `CSV storage upload failed: ${uploadErr.message}` },
          { status: 500 },
        );
      }

      return NextResponse.json({
        fileName: file.name,
        storagePath,
        headers,
        rowCount: parsed.data.length,
        rows: parsed.data.slice(0, 50),
      });
    }

    if (kind === "logo" || kind === "background_image") {
      const isBg = kind === "background_image";
      if (!ALLOWED_LOGO_EXTS.has(ext)) {
        return NextResponse.json(
          {
            error: isBg
              ? "Background images must be PNG, JPG, JPEG, SVG, or WebP."
              : "Logos must be PNG, JPG, JPEG, SVG, or WebP.",
          },
          { status: 400 },
        );
      }

      const mime =
        ext === "svg"
          ? "image/svg+xml"
          : ext === "png"
            ? "image/png"
            : ext === "webp"
              ? "image/webp"
              : "image/jpeg";

      const folder = isBg ? "backgrounds" : "logos";
      const storagePath = `${session.userId}/${folder}/${Date.now()}_${safeName}`;
      const { error: uploadErr } = await admin.storage
        .from("design-uploads")
        .upload(storagePath, buffer, { contentType: mime, upsert: true });

      if (uploadErr) {
        return NextResponse.json(
          {
            error: `${isBg ? "Background" : "Logo"} upload failed: ${uploadErr.message}`,
          },
          { status: 500 },
        );
      }

      let naturalWidth: number | null = null;
      let naturalHeight: number | null = null;
      try {
        const meta = await sharp(buffer).metadata();
        if (meta.width && meta.height && meta.width > 0 && meta.height > 0) {
          naturalWidth = meta.width;
          naturalHeight = meta.height;
        }
      } catch {
        // Fallback smoothly to viewBox or 1:1 below.
      }
      if ((!naturalWidth || !naturalHeight) && ext === "svg") {
        const svgHead = buffer.toString("utf8", 0, Math.min(buffer.byteLength, 2048));
        const vbMatch = svgHead.match(
          /viewBox\s*=\s*["'][\s\d.+-]*[\s,]+[\d.+-]+[\s,]+([\d.]+)[\s,]+([\d.]+)["']/i,
        );
        if (vbMatch) {
          const vbW = Number(vbMatch[1]);
          const vbH = Number(vbMatch[2]);
          if (Number.isFinite(vbW) && Number.isFinite(vbH) && vbW > 0 && vbH > 0) {
            naturalWidth = Math.round(vbW);
            naturalHeight = Math.round(vbH);
          }
        }
      }
      const aspectRatio =
        naturalWidth && naturalHeight
          ? Number((naturalWidth / naturalHeight).toFixed(4))
          : 1;

      // Generate lightweight preview thumbnail so design JSON never bloats past serverless body limits
      const thumbMaxDim = isBg ? 720 : 420;
      let previewDataUrl: string;
      if (ext === "svg" && buffer.byteLength <= 200 * 1024) {
        previewDataUrl = `data:image/svg+xml;base64,${buffer.toString("base64")}`;
      } else {
        const thumbBuf = await sharp(buffer)
          .resize(thumbMaxDim, thumbMaxDim, { fit: "inside", withoutEnlargement: true })
          .png({ compressionLevel: 8 })
          .toBuffer();
        previewDataUrl = `data:image/png;base64,${thumbBuf.toString("base64")}`;
      }

      return NextResponse.json({
        fileName: file.name,
        fileFormat: ext,
        fileSizeBytes: file.size,
        storagePath,
        dataUrl: previewDataUrl,
        naturalWidth,
        naturalHeight,
        aspectRatio,
      });
    }

    // Finished artwork upload path (PDF, SVG, AI, PNG)
    if (!ALLOWED_ARTWORK_EXTS.has(ext)) {
      return NextResponse.json(
        { error: "Finished artwork must be PDF, SVG, AI, or PNG." },
        { status: 400 },
      );
    }

    const storagePath = `${session.userId}/${Date.now()}_${safeName}`;
    const { error: uploadErr } = await admin.storage
      .from("design-uploads")
      .upload(storagePath, buffer, {
        // Derive the stored MIME type from the validated extension rather than
        // trusting the client-supplied `file.type` (e.g. text/html).
        contentType: ARTWORK_MIME_TYPES[ext] ?? "application/octet-stream",
        upsert: true,
      });

    if (uploadErr) {
      return NextResponse.json(
        { error: `Artwork upload failed: ${uploadErr.message}` },
        { status: 500 },
      );
    }

    return NextResponse.json({
      fileName: file.name,
      fileFormat: ext,
      fileSizeBytes: file.size,
      storagePath,
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to process file upload." },
      { status: 500 },
    );
  }
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthorizedApiSession } from "@/lib/auth/session";
import { RATE_LIMITS, enforceRateLimit } from "@/lib/security/rate-limit";
import { isOwnedStoragePath, rejectOversizedBody } from "@/lib/security/request-guards";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isElementInsidePrintArea } from "@/lib/domain/fitting";
import { renderDesignToSvg } from "@/lib/domain/svg-renderer";
import type { DesignDocumentState } from "@/types/domain";

const saveDesignSchema = z.object({
  designId: z.string().uuid().optional().nullable(),
  productId: z.string().min(1),
  templateId: z.string().optional(),
  title: z.string().trim().min(2).max(120),
  configurationSnapshot: z.record(z.string(), z.unknown()),
  designState: z.record(z.string(), z.unknown()),
});

// Design JSON carries element data plus small preview thumbnails; anything far
// beyond this is abuse (and exceeds typical serverless body limits anyway).
const MAX_DESIGN_BODY_BYTES = 5 * 1024 * 1024;

/**
 * Collects every storage path a design references. The print engine later
 * downloads these with the service role, so they must belong to the caller.
 */
function collectReferencedStoragePaths(state: DesignDocumentState): unknown[] {
  const paths: unknown[] = [];
  if (state.uploadedArtwork) paths.push(state.uploadedArtwork.storagePath);
  if (state.csvMerge) paths.push(state.csvMerge.storagePath);
  if (state.background && state.background.imageStoragePath !== undefined) {
    paths.push(state.background.imageStoragePath);
  }
  for (const el of Array.isArray(state.elements) ? state.elements : []) {
    if (el && el.logoStoragePath !== undefined) paths.push(el.logoStoragePath);
  }
  return paths;
}

/**
 * Saves customer artwork + readiness score/configuration metadata (PRD §06, §09, §10).
 */
export async function POST(request: Request) {
  const limited = await enforceRateLimit(request, RATE_LIMITS.designsWrite);
  if (limited) return limited;

  const tooLarge = rejectOversizedBody(request, MAX_DESIGN_BODY_BYTES);
  if (tooLarge) return tooLarge;

  const session = await getAuthorizedApiSession(["customer", "admin"]);
  if (!session) {
    return NextResponse.json(
      { error: "Please sign in to save designs to your account." },
      { status: 401 },
    );
  }

  try {
    const body = await request.json();
    const parsed = saveDesignSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid design payload." },
        { status: 400 },
      );
    }

    const designState = parsed.data.designState as unknown as DesignDocumentState;

    // Prevent referencing another user's uploads (IDOR via print-engine downloads).
    if (
      session.profile.role !== "admin" &&
      !collectReferencedStoragePaths(designState).every((path) =>
        isOwnedStoragePath(path, session.userId),
      )
    ) {
      return NextResponse.json(
        { error: "Design references files that do not belong to your account." },
        { status: 403 },
      );
    }

    // Server-side enforcement of print-area constraints (PRD §06)
    const allInsideBounds = (designState.elements ?? []).every((el) =>
      isElementInsidePrintArea(el, designState.printAreaBounds),
    );
    if (!allInsideBounds) {
      return NextResponse.json(
        {
          error:
            "Print-area constraint violation: all artwork elements must sit inside the printable zone.",
        },
        { status: 400 },
      );
    }

    const previewSvg = renderDesignToSvg(designState, {
      includeBleed: false,
      showPrintGuides: false,
    });

    const readinessScore =
      designState.mode === "upload"
        ? designState.uploadedArtwork
          ? 100
          : 60
        : (designState.elements?.length ?? 0) > 0
          ? 100
          : 70;

    const designScoreMeta = {
      readinessScore,
      printAreaVerified: true,
      dpi: designState.dpi,
      bleedMm: designState.bleedMm,
      mode: designState.mode,
      hasCsvMerge: Boolean(designState.csvMerge),
      csvRowCount: designState.csvMerge?.rowCount ?? 0,
    };

    const supabase = await createSupabaseServerClient();
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(parsed.data.productId);
    if (!isUuid) {
      return NextResponse.json(
        { error: "Database product ID required. Apply Part 1–3 SQL migrations in Supabase." },
        { status: 400 },
      );
    }

    let uploadedAssetId: string | null = null;
    if (designState.uploadedArtwork) {
      const { data: assetRow } = await supabase
        .from("design_assets")
        .insert({
          user_id: session.userId,
          asset_type: "finished_artwork",
          file_name: designState.uploadedArtwork.fileName,
          file_format: designState.uploadedArtwork.fileFormat,
          file_size_bytes: Math.max(1, designState.uploadedArtwork.fileSizeBytes),
          storage_path: designState.uploadedArtwork.storagePath,
          validation_metadata: { verified: true },
        })
        .select("id")
        .single();
      uploadedAssetId = assetRow?.id ?? null;
    }

    let csvAssetId: string | null = null;
    if (designState.csvMerge) {
      const { data: csvRow } = await supabase
        .from("design_assets")
        .insert({
          user_id: session.userId,
          asset_type: "csv_data",
          file_name: designState.csvMerge.fileName,
          file_format: "csv",
          file_size_bytes: Math.max(1, designState.csvMerge.rowCount * 32),
          storage_path: designState.csvMerge.storagePath,
          validation_metadata: {
            rowCount: designState.csvMerge.rowCount,
            columnMapping: designState.csvMerge.columnMapping,
          },
        })
        .select("id")
        .single();
      csvAssetId = csvRow?.id ?? null;
    }

    const payloadRow = {
      user_id: session.userId,
      organization_id: session.profile.organizationId,
      product_id: parsed.data.productId,
      template_id:
        parsed.data.templateId && /^[0-9a-f]{8}-/i.test(parsed.data.templateId)
          ? parsed.data.templateId
          : null,
      title: parsed.data.title,
      configuration_snapshot: parsed.data.configurationSnapshot,
      design_state: designState,
      uploaded_asset_id: uploadedAssetId,
      csv_asset_id: csvAssetId,
      design_score_meta: designScoreMeta,
      preview_svg: previewSvg,
    };

    let savedDesign:
      | {
          id: string;
          title: string;
          design_score_meta: unknown;
          created_at: string;
        }
      | null = null;
    let error: { message?: string } | null = null;

    if (parsed.data.designId) {
      let updateQuery = supabase
        .from("saved_designs")
        .update({
          title: payloadRow.title,
          product_id: payloadRow.product_id,
          template_id: payloadRow.template_id,
          configuration_snapshot: payloadRow.configuration_snapshot,
          design_state: payloadRow.design_state,
          uploaded_asset_id: payloadRow.uploaded_asset_id,
          csv_asset_id: payloadRow.csv_asset_id,
          design_score_meta: payloadRow.design_score_meta,
          preview_svg: payloadRow.preview_svg,
        })
        .eq("id", parsed.data.designId);

      if (session.profile.role !== "admin") {
        updateQuery = updateQuery.eq("user_id", session.userId);
      }

      const updateRes = await updateQuery
        .select("id, title, design_score_meta, created_at")
        .maybeSingle();

      savedDesign = updateRes.data ?? null;
      error = updateRes.error;

      if (!error && !savedDesign) {
        return NextResponse.json(
          { error: "Saved design not found or access denied." },
          { status: 404 },
        );
      }
    }

    if (!savedDesign && !error) {
      const insertRes = await supabase
        .from("saved_designs")
        .insert(payloadRow)
        .select("id, title, design_score_meta, created_at")
        .single();
      savedDesign = insertRes.data ?? null;
      error = insertRes.error;
    }

    if (error || !savedDesign) {
      return NextResponse.json(
        { error: error?.message ?? "Could not save design." },
        { status: 400 },
      );
    }

    return NextResponse.json({
      design: savedDesign,
      previewSvg,
    });
  } catch {
    return NextResponse.json(
      { error: "Unexpected error saving design." },
      { status: 500 },
    );
  }
}

export async function GET(request: Request) {
  const limited = await enforceRateLimit(request, RATE_LIMITS.designsRead);
  if (limited) return limited;

  const session = await getAuthorizedApiSession(["customer", "admin"]);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("saved_designs")
    .select(
      "id, title, product_id, configuration_snapshot, design_score_meta, preview_svg, created_at",
    )
    .eq("user_id", session.userId)
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ designs: data ?? [] });
}

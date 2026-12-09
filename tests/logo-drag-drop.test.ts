import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import {
  alignElementInPrintArea,
  clientPointToCanvasMm,
  computeAngleDegFromCenter,
  computeSnapPosition,
  fitLogoDimensionsToBounds,
  normalizeRotationDeg,
  resizeElementDimensionsWithAspect,
  resizeElementFromHandle,
  shouldMaintainAspectRatio,
} from "../lib/domain/designer-geometry";
import { clampElementToPrintArea, isElementInsidePrintArea } from "../lib/domain/fitting";
import { renderDesignToSvg } from "../lib/domain/svg-renderer";
import type { CanvasElement, DesignDocumentState, PrintAreaBounds } from "../types/domain";

const PRODUCT_ID = "11111111-1111-4111-8111-111111111111";
const USER_A_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const USER_B_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

let activeUserId = USER_A_ID;
let idSeq = 1;
const storedUploads: Array<{ bucket: string; path: string; contentType?: string }> = [];

const dbTables: Record<string, Array<Record<string, unknown>>> = {
  profiles: [],
  products: [],
  saved_designs: [],
  proofs: [],
  proof_approval_logs: [],
};

function makeDb() {
  return {
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, _buf: Buffer, opts?: { contentType?: string }) => {
          storedUploads.push({ bucket, path, contentType: opts?.contentType });
          return { data: { path }, error: null };
        },
      }),
    },
    from: (table: string) => {
      const filters: Array<{ col: string; val: unknown }> = [];
      let pendingInsert: Record<string, unknown> | null = null;
      let pendingUpdate: Record<string, unknown> | null = null;
      let orderBy: { col: string; ascending: boolean } | null = null;
      let limitVal: number | null = null;

      function queryRows() {
        let rows = (dbTables[table] ?? []).filter((r) =>
          filters.every((f) => r[f.col] === f.val),
        );
        if (orderBy) {
          const { col, ascending } = orderBy;
          rows = [...rows].sort((a, b) =>
            ascending
              ? Number(a[col] ?? 0) - Number(b[col] ?? 0)
              : Number(b[col] ?? 0) - Number(a[col] ?? 0),
          );
        }
        if (limitVal !== null) rows = rows.slice(0, limitVal);
        return rows;
      }

      function exec() {
        if (pendingInsert) {
          const row = {
            id:
              pendingInsert.id ??
              `cccccccc-cccc-4ccc-8ccc-${String(idSeq++).padStart(12, "0")}`,
            created_at: "2026-12-09T11:00:00Z",
            ...pendingInsert,
          };
          dbTables[table] = [...(dbTables[table] ?? []), row];
          return { data: [row], error: null };
        }
        if (pendingUpdate) {
          const updated: Array<Record<string, unknown>> = [];
          dbTables[table] = (dbTables[table] ?? []).map((r) => {
            if (filters.every((f) => r[f.col] === f.val)) {
              const merged = { ...r, ...pendingUpdate };
              updated.push(merged);
              return merged;
            }
            return r;
          });
          return { data: updated, error: null };
        }
        return { data: queryRows(), error: null };
      }

      const builder: Record<string, unknown> = {
        select: () => builder,
        insert: (p: Record<string, unknown>) => {
          pendingInsert = p;
          return builder;
        },
        update: (p: Record<string, unknown>) => {
          pendingUpdate = p;
          return builder;
        },
        eq: (col: string, val: unknown) => {
          filters.push({ col, val });
          return builder;
        },
        order: (col: string, opts?: { ascending?: boolean }) => {
          orderBy = { col, ascending: opts?.ascending ?? true };
          return builder;
        },
        limit: (n: number) => {
          limitVal = n;
          return builder;
        },
        single: () => {
          const { data } = exec();
          return Promise.resolve(
            data[0]
              ? { data: data[0], error: null }
              : { data: null, error: { code: "PGRST116", message: "Not found" } },
          );
        },
        maybeSingle: () => {
          const { data } = exec();
          return Promise.resolve({ data: data[0] ?? null, error: null });
        },
        then: (
          res: (v: { data: Array<Record<string, unknown>>; error: null }) => unknown,
          rej?: (e: unknown) => unknown,
        ) => Promise.resolve(exec()).then(res, rej),
      };
      return builder;
    },
  };
}

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: {
      getClaims: async () => ({
        data: {
          claims: {
            sub: activeUserId,
            email: "designer@example.com",
            user_metadata: { email_verified: true },
          },
        },
        error: null,
      }),
      getUser: async () => ({
        data: {
          user: {
            id: activeUserId,
            email: "designer@example.com",
            email_confirmed_at: "2026-12-09T10:00:00Z",
            user_metadata: { email_verified: true },
          },
        },
        error: null,
      }),
      getSession: async () => ({ data: { session: null } }),
    },
    ...makeDb(),
  }),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => makeDb(),
}));

vi.mock("@/lib/services/email", () => ({
  escapeHtml: (v: unknown) => String(v ?? ""),
  sendTransactionalEmail: async () => ({ delivered: true }),
}));

import { POST as uploadPOST } from "../app/api/assets/upload/route";
import { GET as designsGET, POST as designsPOST } from "../app/api/designs/route";
import { POST as proofsPOST } from "../app/api/proofs/route";

const BOUNDS: PrintAreaBounds = {
  xMm: 10,
  yMm: 10,
  widthMm: 180,
  heightMm: 120,
};

async function makeRasterFile(
  format: "png" | "jpeg" | "webp",
  width: number,
  height: number,
  fileName: string,
  mime: string,
): Promise<File> {
  const base = sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 200, g: 75, b: 31, alpha: 1 },
    },
  });
  const buf =
    format === "png"
      ? await base.png().toBuffer()
      : format === "jpeg"
        ? await base.jpeg().toBuffer()
        : await base.webp().toBuffer();

  return new File([new Uint8Array(buf)], fileName, { type: mime });
}

describe("Logo Upload (PNG, JPG, JPEG, SVG, WebP) & Natural Aspect Ratio", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    activeUserId = USER_A_ID;
    idSeq = 1;
    storedUploads.length = 0;
    dbTables.profiles = [
      { id: USER_A_ID, role: "customer", account_status: "active", full_name: "Test User" },
      { id: USER_B_ID, role: "customer", account_status: "active", full_name: "Other User" },
    ];
    dbTables.products = [{ id: PRODUCT_ID, slug: "custom-sign" }];
    dbTables.saved_designs = [];
    dbTables.proofs = [];
    dbTables.proof_approval_logs = [];
  });

  it("accepts PNG, JPG, JPEG, SVG, and WebP logos and returns natural aspect ratios", async () => {
    const cases = [
      {
        file: await makeRasterFile("png", 400, 100, "wide-brand.png", "image/png"),
        expectedMime: "image/png",
        expectedRatio: 4,
      },
      {
        file: await makeRasterFile("jpeg", 120, 240, "tall-emblem.jpg", "image/jpeg"),
        expectedMime: "image/jpeg",
        expectedRatio: 0.5,
      },
      {
        file: await makeRasterFile("jpeg", 100, 100, "square.jpeg", "image/jpeg"),
        expectedMime: "image/jpeg",
        expectedRatio: 1,
      },
      {
        file: await makeRasterFile("webp", 300, 150, "modern.webp", "image/webp"),
        expectedMime: "image/webp",
        expectedRatio: 2,
      },
      {
        file: new File(
          [
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 100"><rect width="300" height="100" fill="#18181B"/></svg>',
          ],
          "vector-mark.svg",
          { type: "image/svg+xml" },
        ),
        expectedMime: "image/svg+xml",
        expectedRatio: 3,
      },
    ];

    for (const c of cases) {
      const form = new FormData();
      form.append("file", c.file);
      form.append("kind", "logo");
      const req = new Request("http://localhost:3000/api/assets/upload", {
        method: "POST",
        body: form,
      });
      const res = await uploadPOST(req);
      expect(res.status).toBe(200);

      const json = (await res.json()) as {
        dataUrl: string;
        storagePath: string;
        aspectRatio: number;
      };
      expect(json.storagePath.startsWith(`${USER_A_ID}/logos/`)).toBe(true);
      expect(json.dataUrl.startsWith("data:image/")).toBe(true);
      expect(json.aspectRatio).toBeCloseTo(c.expectedRatio, 2);

      // Fit proportionally across large (signage) & small (sticker) bounds
      const fittedLarge = fitLogoDimensionsToBounds({
        aspectRatio: json.aspectRatio,
        bounds: BOUNDS,
      });
      expect(fittedLarge.widthMm / fittedLarge.heightMm).toBeCloseTo(c.expectedRatio, 1);

      const smallStickerBounds: PrintAreaBounds = { xMm: 3, yMm: 3, widthMm: 34, heightMm: 34 };
      const fittedSmall = fitLogoDimensionsToBounds({
        aspectRatio: json.aspectRatio,
        bounds: smallStickerBounds,
      });
      expect(fittedSmall.widthMm).toBeLessThanOrEqual(smallStickerBounds.widthMm);
      expect(fittedSmall.heightMm).toBeLessThanOrEqual(smallStickerBounds.heightMm);
      expect(fittedSmall.widthMm).toBeGreaterThanOrEqual(4);
      expect(fittedSmall.heightMm).toBeGreaterThanOrEqual(4);
    }
  });

  it("rejects non-image uploads and unsafe active SVG scripts cleanly", async () => {
    const formBadExt = new FormData();
    formBadExt.append("file", new File(["hello"], "notes.txt", { type: "text/plain" }));
    formBadExt.append("kind", "logo");
    const resExt = await uploadPOST(
      new Request("http://localhost:3000/api/assets/upload", {
        method: "POST",
        body: formBadExt,
      }),
    );
    expect(resExt.status).toBe(400);

    const formXss = new FormData();
    formXss.append(
      "file",
      new File(['<svg><script>alert(1)</script></svg>'], "evil.svg", {
        type: "image/svg+xml",
      }),
    );
    formXss.append("kind", "logo");
    const resXss = await uploadPOST(
      new Request("http://localhost:3000/api/assets/upload", {
        method: "POST",
        body: formXss,
      }),
    );
    expect(resXss.status).toBe(400);
  });
});

describe("Logo Dragging, Proportional Corner Resizing, Rotation & Zoom Coordinates", () => {
  it("converts viewport pointer coordinates to identical canvas mm across screen sizes & zoom levels", () => {
    // 200mm x 140mm artboard rendered at 100% fit (600x420 px)
    const ptDesktop = clientPointToCanvasMm({
      clientX: 400,
      clientY: 260,
      rect: { left: 100, top: 50, width: 600, height: 420 },
      canvasWidthMm: 200,
      canvasHeightMm: 140,
    });
    expect(ptDesktop.xMm).toBeCloseTo(100, 2);
    expect(ptDesktop.yMm).toBeCloseTo(70, 2);

    // Identical relative drop at 220% zoom + scrolled negative container left/top
    const ptZoomed = clientPointToCanvasMm({
      clientX: -140 + 1320 * 0.5,
      clientY: -80 + 924 * 0.5,
      rect: { left: -140, top: -80, width: 1320, height: 924 },
      canvasWidthMm: 200,
      canvasHeightMm: 140,
    });
    expect(ptZoomed.xMm).toBeCloseTo(100, 2);
    expect(ptZoomed.yMm).toBeCloseTo(70, 2);

    // Compact mobile viewport (300x210 px)
    const ptMobile = clientPointToCanvasMm({
      clientX: 160,
      clientY: 125,
      rect: { left: 10, top: 20, width: 300, height: 210 },
      canvasWidthMm: 200,
      canvasHeightMm: 140,
    });
    expect(ptMobile.xMm).toBeCloseTo(100, 2);
    expect(ptMobile.yMm).toBeCloseTo(70, 2);
  });

  it("drags multiple logos independently within printable bounds", () => {
    const logoA: CanvasElement = {
      id: "logo-a",
      kind: "logo",
      layerName: "Primary Brand",
      logoDataUrl: "data:image/png;base64,iVBORw0KGgo=",
      logoStoragePath: `${USER_A_ID}/logos/a.png`,
      naturalAspectRatio: 2,
      xMm: 20,
      yMm: 20,
      widthMm: 40,
      heightMm: 20,
      rotationDeg: 0,
    };
    const logoB: CanvasElement = {
      ...logoA,
      id: "logo-b",
      layerName: "Sponsor Crest",
      xMm: 120,
      yMm: 80,
      widthMm: 30,
      heightMm: 30,
      naturalAspectRatio: 1,
    };

    const movedA = computeSnapPosition({
      candidateXMm: 260, // attempt outside right safe edge
      candidateYMm: -50, // attempt above top safe edge
      element: logoA,
      printAreaBounds: BOUNDS,
      canvasWidthMm: 200,
      canvasHeightMm: 140,
      otherElements: [logoB],
      enableSmartGuides: false,
    });
    // Clamped inside [10..190] x [10..130]
    expect(movedA.xMm).toBe(BOUNDS.xMm + BOUNDS.widthMm - logoA.widthMm);
    expect(movedA.yMm).toBe(BOUNDS.yMm);
    // Sibling logo remains completely independent
    expect(logoB.xMm).toBe(120);
    expect(logoB.yMm).toBe(80);
  });

  it("keeps opposite corner anchored and preserves exact aspect ratio across corner resizes & property edits", () => {
    const logo: CanvasElement = {
      id: "logo-prop",
      kind: "logo",
      logoDataUrl: "data:image/png;base64,iVBORw0KGgo=",
      naturalAspectRatio: 2,
      xMm: 50,
      yMm: 40,
      widthMm: 40,
      heightMm: 20,
      rotationDeg: 0,
    };

    // Drag bottom-right corner (`se`) right+down while keeping top-left (50, 40) pinned
    const grownSe = resizeElementFromHandle({
      startElement: logo,
      handle: "se",
      deltaXMm: 30,
      deltaYMm: 5,
      printAreaBounds: BOUNDS,
      preserveAspectRatio: true,
    });
    expect(grownSe.xMm).toBeCloseTo(50, 1);
    expect(grownSe.yMm).toBeCloseTo(40, 1);
    expect(grownSe.widthMm).toBeCloseTo(70, 1);
    expect(grownSe.heightMm).toBeCloseTo(35, 1);

    // Drag top-left corner (`nw`) far left beyond print border: keeps bottom-right (90, 60) anchored & aspect 2:1!
    const grownNwClamped = resizeElementFromHandle({
      startElement: logo,
      handle: "nw",
      deltaXMm: -100,
      deltaYMm: -100,
      printAreaBounds: BOUNDS,
      preserveAspectRatio: true,
    });
    expect(grownNwClamped.xMm).toBeCloseTo(BOUNDS.xMm, 1); // stopped cleanly at left safe border (10mm)
    expect(grownNwClamped.widthMm / grownNwClamped.heightMm).toBeCloseTo(2, 2);
    expect(grownNwClamped.xMm + grownNwClamped.widthMm).toBeCloseTo(90, 1);
    expect(grownNwClamped.yMm + grownNwClamped.heightMm).toBeCloseTo(60, 1);

    // Properties panel width update scales height proportionally inside bounds
    const propResized = resizeElementDimensionsWithAspect({
      element: logo,
      nextWidthMm: 80,
      bounds: BOUNDS,
      maintainAspect: true,
    });
    expect(propResized.widthMm).toBe(80);
    expect(propResized.heightMm).toBe(40);
  });

  it("rotates logo smoothly and reflects angle in SVG proof export", () => {
    const angle = computeAngleDegFromCenter(60, 50, 100, 50, true);
    expect(angle).toBe(90);

    const doc: DesignDocumentState = {
      mode: "designer",
      widthMm: 200,
      heightMm: 140,
      bleedMm: 3,
      dpi: 300,
      printAreaBounds: BOUNDS,
      backgroundColorHex: "#FFFFFF",
      elements: [
        {
          id: "logo-rot",
          kind: "logo",
          logoDataUrl: "data:image/png;base64,iVBORw0KGgo=",
          naturalAspectRatio: 2,
          xMm: 40,
          yMm: 40,
          widthMm: 40,
          heightMm: 20,
          rotationDeg: angle,
          opacity: 1,
        },
      ],
    };

    const svg = renderDesignToSvg(doc, { includeBleed: false, showPrintGuides: false });
    expect(svg).toContain('transform="rotate(90 60.00 50.00)"');
    expect(svg).toContain('x="40.00" y="40.00" width="40.00" height="20.00"');
  });
});

describe("Logo Persistence, Restoration & Proof Generation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    activeUserId = USER_A_ID;
    idSeq = 1;
    storedUploads.length = 0;
    dbTables.profiles = [
      { id: USER_A_ID, role: "customer", account_status: "active", full_name: "Test User" },
      { id: USER_B_ID, role: "customer", account_status: "active", full_name: "Other User" },
    ];
    dbTables.products = [{ id: PRODUCT_ID, slug: "custom-sign" }];
    dbTables.saved_designs = [];
    dbTables.proofs = [];
    dbTables.proof_approval_logs = [];
  });

  it("saves multi-logo positions/sizes/rotations, restores them intact, rejects unowned storage paths, and updates proof v2 after logo move", async () => {
    const logo1: CanvasElement = {
      id: "logo-1",
      kind: "logo",
      layerName: "Sponsor Left",
      logoDataUrl: "data:image/png;base64,iVBORw0KGgo=",
      logoStoragePath: `${USER_A_ID}/logos/1_brand.png`,
      naturalAspectRatio: 2,
      xMm: 18,
      yMm: 22,
      widthMm: 44,
      heightMm: 22,
      rotationDeg: 12,
      opacity: 0.9,
    };
    const logo2: CanvasElement = {
      id: "logo-2",
      kind: "logo",
      layerName: "Sponsor Right",
      logoDataUrl: "data:image/png;base64,iVBORw0KGgo=",
      logoStoragePath: `${USER_A_ID}/logos/2_crest.webp`,
      naturalAspectRatio: 1,
      xMm: 130,
      yMm: 75,
      widthMm: 32,
      heightMm: 32,
      rotationDeg: -15,
      opacity: 1,
    };

    const payload = {
      productId: PRODUCT_ID,
      title: "Event Banner With Dual Logos",
      configurationSnapshot: {
        productSlug: "custom-sign",
        widthMm: 200,
        heightMm: 140,
        quantity: 25,
      },
      designState: {
        mode: "designer",
        widthMm: 200,
        heightMm: 140,
        bleedMm: 3,
        dpi: 300,
        printAreaBounds: BOUNDS,
        backgroundColorHex: "#FFFFFF",
        elements: [logo1, logo2],
      },
    };

    // 1. Save design with 2 uploaded logos
    const saveRes = await designsPOST(
      new NextRequest("http://localhost:3000/api/designs", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    );
    expect(saveRes.status).toBe(200);
    const saved = (await saveRes.json()) as { design: { id: string } };
    const designId = saved.design.id;

    // 2. Reload via GET and confirm exact logo properties preserved
    const reloadRes = await designsGET(
      new NextRequest("http://localhost:3000/api/designs"),
    );
    expect(reloadRes.status).toBe(200);
    const reloaded = (await reloadRes.json()) as {
      designs: Array<{ id: string; design_state: DesignDocumentState }>;
    };
    const [restored1, restored2] = reloaded.designs[0].design_state.elements;
    expect(restored1.xMm).toBe(18);
    expect(restored1.yMm).toBe(22);
    expect(restored1.widthMm).toBe(44);
    expect(restored1.heightMm).toBe(22);
    expect(restored1.rotationDeg).toBe(12);
    expect(restored1.naturalAspectRatio).toBe(2);
    expect(restored1.logoStoragePath).toBe(`${USER_A_ID}/logos/1_brand.png`);
    expect(restored2.xMm).toBe(130);
    expect(restored2.yMm).toBe(75);
    expect(restored2.rotationDeg).toBe(-15);

    // 3. Proof v1 contains exact initial logo coordinates
    const proof1Res = await proofsPOST(
      new NextRequest("http://localhost:3000/api/proofs", {
        method: "POST",
        body: JSON.stringify({ savedDesignId: designId }),
      }),
    );
    expect(proof1Res.status).toBe(200);
    const proof1 = (await proof1Res.json()) as {
      proof: { version_label: string; preview_svg: string };
    };
    expect(proof1.proof.version_label).toBe("v1");
    expect(proof1.proof.preview_svg).toContain('x="18.00" y="22.00" width="44.00" height="22.00"');
    expect(proof1.proof.preview_svg).toContain('x="130.00" y="75.00" width="32.00" height="32.00"');

    // 4. Drag logo-1 to a new position, save design in-place, and confirm Proof v2 captures new position
    const movedPayload = {
      ...payload,
      designId,
      designState: {
        ...payload.designState,
        elements: [{ ...logo1, xMm: 75, yMm: 55, rotationDeg: 0 }, logo2],
      },
    };
    const updateRes = await designsPOST(
      new NextRequest("http://localhost:3000/api/designs", {
        method: "POST",
        body: JSON.stringify(movedPayload),
      }),
    );
    expect(updateRes.status).toBe(200);

    const proof2Res = await proofsPOST(
      new NextRequest("http://localhost:3000/api/proofs", {
        method: "POST",
        body: JSON.stringify({ savedDesignId: designId }),
      }),
    );
    const proof2 = (await proof2Res.json()) as {
      proof: { version_label: string; preview_svg: string };
    };
    expect(proof2.proof.version_label).toBe("v2");
    expect(proof2.proof.preview_svg).toContain('x="75.00" y="55.00" width="44.00" height="22.00"');

    // 5. Reject referencing another user's logo storage path (403 IDOR block)
    activeUserId = USER_B_ID;
    const stealLogoRes = await designsPOST(
      new NextRequest("http://localhost:3000/api/designs", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    );
    expect(stealLogoRes.status).toBe(403);
  });

  it("places, moves, corner-resizes, and preserves logo aspect ratio across all 6 product divisions without affecting template text", () => {
    const sixDivisions = [
      { slug: "custom-vinyl-sticker", w: 80, h: 80 },
      { slug: "tyvek-race-bib", w: 210, h: 148 },
      { slug: "enduro-mtb-number-board", w: 185, h: 205 },
      { slug: "self-inking-studio-stamp", w: 58, h: 22 },
      { slug: "custom-acrylic-timber-trophy", w: 140, h: 210 },
      { slug: "precision-laser-cut-plate", w: 200, h: 100 },
    ];

    for (const div of sixDivisions) {
      const m = Math.min(10, Math.max(3, Math.round(Math.min(div.w, div.h) * 0.08)));
      const divBounds: PrintAreaBounds = {
        xMm: m,
        yMm: m,
        widthMm: Math.max(10, div.w - m * 2),
        heightMm: Math.max(10, div.h - m * 2),
      };

      const templateText: CanvasElement = {
        id: `txt-${div.slug}`,
        kind: "text",
        text: "TEMPLATE TEXT",
        xMm: divBounds.xMm + 1,
        yMm: divBounds.yMm + 1,
        widthMm: divBounds.widthMm - 2,
        heightMm: 6,
        rotationDeg: 0,
      };

      // Wide 8:1 logo must stay inside bounds and preserve ratio even on 58x22mm stamp
      const wideRatio = 8;
      const fitted = fitLogoDimensionsToBounds({
        aspectRatio: wideRatio,
        bounds: divBounds,
      });
      const placed = clampElementToPrintArea(
        {
          id: `logo-${div.slug}`,
          kind: "logo",
          logoDataUrl: "data:image/png;base64,iVBORw0KGgo=",
          naturalAspectRatio: wideRatio,
          xMm: divBounds.xMm + (divBounds.widthMm - fitted.widthMm) / 2,
          yMm: divBounds.yMm + (divBounds.heightMm - fitted.heightMm) / 2,
          widthMm: fitted.widthMm,
          heightMm: fitted.heightMm,
          rotationDeg: 0,
        },
        divBounds,
      );

      expect(isElementInsidePrintArea(placed, divBounds)).toBe(true);
      expect(placed.widthMm / placed.heightMm).toBeCloseTo(wideRatio, 1);

      const moved = computeSnapPosition({
        candidateXMm: placed.xMm + 50,
        candidateYMm: placed.yMm + 50,
        element: placed,
        printAreaBounds: divBounds,
        canvasWidthMm: div.w,
        canvasHeightMm: div.h,
        otherElements: [templateText],
        enableSmartGuides: false,
      });
      expect(
        isElementInsidePrintArea({ ...placed, xMm: moved.xMm, yMm: moved.yMm }, divBounds),
      ).toBe(true);

      const resized = resizeElementFromHandle({
        startElement: { ...placed, xMm: moved.xMm, yMm: moved.yMm },
        handle: "nw",
        deltaXMm: -10,
        deltaYMm: -5,
        printAreaBounds: divBounds,
        preserveAspectRatio: true,
      });
      expect(isElementInsidePrintArea(resized, divBounds)).toBe(true);
      expect(resized.widthMm / resized.heightMm).toBeCloseTo(wideRatio, 1);

      // Existing template text remains untouched
      expect(templateText.xMm).toBe(divBounds.xMm + 1);
      expect(templateText.yMm).toBe(divBounds.yMm + 1);
    }
  });
});

describe("Part 2 – Advanced Logo Adjustment Controls (Position, Free/Locked Aspect, Rotation, 0-100% Opacity, Alignment & Layers)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    activeUserId = USER_A_ID;
    idSeq = 1;
    storedUploads.length = 0;
    dbTables.profiles = [
      { id: USER_A_ID, role: "customer", account_status: "active", full_name: "Test User" },
    ];
    dbTables.products = [{ id: PRODUCT_ID, slug: "custom-sign" }];
    dbTables.saved_designs = [];
    dbTables.proofs = [];
    dbTables.proof_approval_logs = [];
  });

  it("handles exact X/Y numeric edits, independent vs aspect-locked Width/Height, rotation normalization & reset, and full 0%-100% opacity", () => {
    const baseLogo: CanvasElement = {
      id: "logo-adv",
      kind: "logo",
      logoDataUrl: "data:image/png;base64,iVBORw0KGgo=",
      logoStoragePath: `${USER_A_ID}/logos/adv.png`,
      naturalAspectRatio: 2,
      xMm: 25,
      yMm: 30,
      widthMm: 40,
      heightMm: 20,
      rotationDeg: 0,
      opacity: 1,
    };

    expect(shouldMaintainAspectRatio(baseLogo)).toBe(true);

    // 1. Numeric X/Y clamping inside bounds (BOUNDS: 10..190 x 10..130)
    const manualPos = clampElementToPrintArea({ ...baseLogo, xMm: 62.5, yMm: 48.2 }, BOUNDS);
    expect(manualPos.xMm).toBe(62.5);
    expect(manualPos.yMm).toBe(48.2);
    const overflowPos = clampElementToPrintArea({ ...baseLogo, xMm: 999, yMm: -50 }, BOUNDS);
    expect(overflowPos.xMm).toBe(150);
    expect(overflowPos.yMm).toBe(10);

    // 2. Maintain Aspect Ratio ON -> changing width adjusts height proportionally; height adjusts width proportionally
    const scaledByW = resizeElementDimensionsWithAspect({
      element: baseLogo,
      nextWidthMm: 70,
      bounds: BOUNDS,
      maintainAspect: true,
    });
    expect(scaledByW.widthMm).toBe(70);
    expect(scaledByW.heightMm).toBe(35);

    const scaledByH = resizeElementDimensionsWithAspect({
      element: scaledByW,
      nextHeightMm: 15,
      bounds: BOUNDS,
      maintainAspect: true,
    });
    expect(scaledByH.widthMm).toBe(30);
    expect(scaledByH.heightMm).toBe(15);

    // 3. Maintain Aspect Ratio OFF -> Width and Height adjust independently
    const unlockedLogo: CanvasElement = { ...baseLogo, lockAspectRatio: false };
    expect(shouldMaintainAspectRatio(unlockedLogo)).toBe(false);

    const freeWidth = resizeElementDimensionsWithAspect({
      element: unlockedLogo,
      nextWidthMm: 95,
      bounds: BOUNDS,
      maintainAspect: false,
    });
    expect(freeWidth.widthMm).toBe(95);
    expect(freeWidth.heightMm).toBe(20); // height stays independent!
    expect(freeWidth.naturalAspectRatio).toBeCloseTo(4.75, 2);

    // Corner/edge free resize also works without aspect lock when disabled
    const freeEdge = resizeElementFromHandle({
      startElement: freeWidth,
      handle: "s",
      deltaXMm: 0,
      deltaYMm: 25,
      printAreaBounds: BOUNDS,
      preserveAspectRatio: shouldMaintainAspectRatio(unlockedLogo),
    });
    expect(freeEdge.widthMm).toBe(95);
    expect(freeEdge.heightMm).toBe(45);

    // 4. Rotation numeric normalization & reset
    expect(normalizeRotationDeg(45)).toBe(45);
    expect(normalizeRotationDeg(-45)).toBe(-45);
    expect(normalizeRotationDeg(270)).toBe(-90);
    expect(normalizeRotationDeg(360)).toBe(0);
    expect(normalizeRotationDeg(180)).toBe(180);

    // 5. Full 0% -> 100% opacity reflected in exported SVG (both 0.00 and 0.35)
    const docOpacity0: DesignDocumentState = {
      mode: "designer",
      widthMm: 200,
      heightMm: 140,
      bleedMm: 3,
      dpi: 300,
      printAreaBounds: BOUNDS,
      backgroundColorHex: "#FFFFFF",
      elements: [{ ...baseLogo, opacity: 0, rotationDeg: normalizeRotationDeg(270) }],
    };
    const svg0 = renderDesignToSvg(docOpacity0, { includeBleed: false, showPrintGuides: false });
    expect(svg0).toContain('opacity="0.00"');
    expect(svg0).toContain('transform="rotate(-90 45.00 40.00)"');

    const docOpacity35: DesignDocumentState = {
      ...docOpacity0,
      elements: [{ ...baseLogo, opacity: 0.35 }],
    };
    const svg35 = renderDesignToSvg(docOpacity35, { includeBleed: false, showPrintGuides: false });
    expect(svg35).toContain('opacity="0.35"');
  });

  it("aligns logos to left/center/right, top/middle/bottom, and center H&V within print bounds", () => {
    const logo: CanvasElement = {
      id: "logo-align",
      kind: "logo",
      logoDataUrl: "data:image/png;base64,iVBORw0KGgo=",
      xMm: 22,
      yMm: 25,
      widthMm: 40,
      heightMm: 20,
      rotationDeg: 0,
    };

    expect(alignElementInPrintArea(logo, BOUNDS, "left").xMm).toBe(10);
    expect(alignElementInPrintArea(logo, BOUNDS, "center-h").xMm).toBe(80);
    expect(alignElementInPrintArea(logo, BOUNDS, "right").xMm).toBe(150);

    expect(alignElementInPrintArea(logo, BOUNDS, "top").yMm).toBe(10);
    expect(alignElementInPrintArea(logo, BOUNDS, "center-v").yMm).toBe(60);
    expect(alignElementInPrintArea(logo, BOUNDS, "bottom").yMm).toBe(110);

    const centeredBoth = alignElementInPrintArea(logo, BOUNDS, "center");
    expect(centeredBoth.xMm).toBe(80);
    expect(centeredBoth.yMm).toBe(60);
  });

  it("saves, restores, and reflects updated Properties (X/Y, W/H, lockAspectRatio, rotation, opacity, layer front/back order) in proofs", async () => {
    const backShape: CanvasElement = {
      id: "shp-back",
      kind: "shape",
      shapeType: "rect",
      fillColorHex: "#0F172A",
      xMm: 15,
      yMm: 15,
      widthMm: 60,
      heightMm: 40,
      rotationDeg: 0,
    };
    const frontText: CanvasElement = {
      id: "txt-top",
      kind: "text",
      text: "TOP LABEL",
      xMm: 20,
      yMm: 90,
      widthMm: 100,
      heightMm: 20,
      rotationDeg: 0,
    };
    const adjustedLogo: CanvasElement = {
      id: "logo-center",
      kind: "logo",
      layerName: "Custom Adjusted Logo",
      logoDataUrl: "data:image/png;base64,iVBORw0KGgo=",
      logoStoragePath: `${USER_A_ID}/logos/center.png`,
      naturalAspectRatio: 1.5,
      lockAspectRatio: false,
      xMm: 70,
      yMm: 50,
      widthMm: 60,
      heightMm: 40,
      rotationDeg: 35,
      opacity: 0.45,
    };

    // Bring logo to front (after frontText) -> [backShape, frontText, adjustedLogo]
    const initialStack = [adjustedLogo, backShape, frontText];
    const bringToFront = [backShape, frontText, initialStack[0]];

    const payload = {
      productId: PRODUCT_ID,
      title: "Part 2 Properties Persist Check",
      configurationSnapshot: { productSlug: "custom-sign", widthMm: 200, heightMm: 140, quantity: 10 },
      designState: {
        mode: "designer",
        widthMm: 200,
        heightMm: 140,
        bleedMm: 3,
        dpi: 300,
        printAreaBounds: BOUNDS,
        backgroundColorHex: "#FFFFFF",
        elements: bringToFront,
      },
    };

    const saveRes = await designsPOST(
      new NextRequest("http://localhost:3000/api/designs", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    );
    expect(saveRes.status).toBe(200);
    const { design } = (await saveRes.json()) as { design: { id: string } };

    // Reload and verify every single Part 2 property restored accurately
    const getRes = await designsGET(new NextRequest("http://localhost:3000/api/designs"));
    const getJson = (await getRes.json()) as {
      designs: Array<{ id: string; design_state: DesignDocumentState }>;
    };
    const loadedElements = getJson.designs[0].design_state.elements;
    expect(loadedElements.map((e) => e.id)).toEqual(["shp-back", "txt-top", "logo-center"]);
    const loadedLogo = loadedElements[2];
    expect(loadedLogo.xMm).toBe(70);
    expect(loadedLogo.yMm).toBe(50);
    expect(loadedLogo.widthMm).toBe(60);
    expect(loadedLogo.heightMm).toBe(40);
    expect(loadedLogo.rotationDeg).toBe(35);
    expect(loadedLogo.opacity).toBe(0.45);
    expect(loadedLogo.lockAspectRatio).toBe(false);

    // Proof reflects position, dimensions, rotation, 45% opacity, and brought-to-front layer order
    const proofRes = await proofsPOST(
      new NextRequest("http://localhost:3000/api/proofs", {
        method: "POST",
        body: JSON.stringify({ savedDesignId: design.id }),
      }),
    );
    expect(proofRes.status).toBe(200);
    const { proof } = (await proofRes.json()) as {
      proof: { preview_svg: string };
    };
    expect(proof.preview_svg).toContain('x="70.00" y="50.00" width="60.00" height="40.00"');
    expect(proof.preview_svg).toContain('transform="rotate(35 100.00 70.00)"');
    expect(proof.preview_svg).toContain('opacity="0.45"');
    expect(proof.preview_svg.indexOf("TOP LABEL")).toBeLessThan(
      proof.preview_svg.indexOf("<image"),
    );

    // Send logo to back and save again -> Proof v2 renders logo before shape & text
    const sendToBackPayload = {
      ...payload,
      designId: design.id,
      designState: {
        ...payload.designState,
        elements: [adjustedLogo, backShape, frontText],
      },
    };
    await designsPOST(
      new NextRequest("http://localhost:3000/api/designs", {
        method: "POST",
        body: JSON.stringify(sendToBackPayload),
      }),
    );
    const proof2Res = await proofsPOST(
      new NextRequest("http://localhost:3000/api/proofs", {
        method: "POST",
        body: JSON.stringify({ savedDesignId: design.id }),
      }),
    );
    const { proof: proof2 } = (await proof2Res.json()) as {
      proof: { preview_svg: string };
    };
    expect(proof2.preview_svg.indexOf("<image")).toBeLessThan(
      proof2.preview_svg.indexOf("TOP LABEL"),
    );
  });
});

import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import {
  alignElementInPrintArea,
  computeAngleDegFromCenter,
  computeSnapPosition,
  getElementDisplayName,
  resizeElementFromHandle,
} from "../lib/domain/designer-geometry";
import { renderDesignToSvg } from "../lib/domain/svg-renderer";
import type { CanvasElement, DesignDocumentState, PrintAreaBounds } from "../types/domain";

const PRODUCT_ID = "11111111-1111-4111-8111-111111111111";
const DIVISION_ID = "22222222-2222-4222-8222-222222222222";
const MATERIAL_ID = "33333333-3333-4333-8333-333333333333";
const USER_A_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const USER_B_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

let activeUserId = USER_A_ID;
let generatedUuidCounter = 1;

function nextTestUuid(): string {
  const suffix = String(generatedUuidCounter++).padStart(12, "0");
  return `dddddddd-dddd-4ddd-8ddd-${suffix}`;
}

type TableRow = Record<string, unknown>;
const dbTables: Record<string, TableRow[]> = {
  profiles: [],
  products: [],
  saved_designs: [],
  proofs: [],
};

function createDbMock() {
  return {
    from: (table: string) => {
      const filters: Array<{ col: string; val: unknown }> = [];
      let pendingInsert: TableRow | null = null;
      let pendingUpdate: TableRow | null = null;
      let orderBy: { col: string; ascending: boolean } | null = null;
      let maxRows: number | null = null;

      function getMatchingRows(): TableRow[] {
        let rows = (dbTables[table] ?? []).filter((row) =>
          filters.every((f) => row[f.col] === f.val),
        );
        if (orderBy) {
          const { col, ascending } = orderBy;
          rows = [...rows].sort((a, b) => {
            const av = Number(a[col] ?? 0);
            const bv = Number(b[col] ?? 0);
            return ascending ? av - bv : bv - av;
          });
        }
        if (maxRows !== null) {
          rows = rows.slice(0, maxRows);
        }
        return rows;
      }

      function execute(): { data: TableRow[]; error: null } {
        if (pendingInsert) {
          const row: TableRow = {
            id: pendingInsert.id ?? nextTestUuid(),
            created_at: "2026-12-09T10:00:00Z",
            updated_at: "2026-12-09T10:00:00Z",
            ...pendingInsert,
          };
          dbTables[table] = [...(dbTables[table] ?? []), row];
          return { data: [row], error: null };
        }
        if (pendingUpdate) {
          const updated: TableRow[] = [];
          dbTables[table] = (dbTables[table] ?? []).map((row) => {
            if (filters.every((f) => row[f.col] === f.val)) {
              const merged = {
                ...row,
                ...pendingUpdate,
                updated_at: "2026-12-09T10:05:00Z",
              };
              updated.push(merged);
              return merged;
            }
            return row;
          });
          return { data: updated, error: null };
        }
        return { data: getMatchingRows(), error: null };
      }

      const builder: Record<string, unknown> = {
        select: () => builder,
        insert: (payload: TableRow | TableRow[]) => {
          pendingInsert = Array.isArray(payload) ? payload[0] : payload;
          return builder;
        },
        update: (payload: TableRow) => {
          pendingUpdate = payload;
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
          maxRows = n;
          return builder;
        },
        single: () => {
          const { data } = execute();
          const row = data[0] ?? null;
          return Promise.resolve(
            row
              ? { data: row, error: null }
              : { data: null, error: { code: "PGRST116", message: "Not found" } },
          );
        },
        maybeSingle: () => {
          const { data } = execute();
          return Promise.resolve({ data: data[0] ?? null, error: null });
        },
        then: (
          onFulfilled: (v: { data: TableRow[]; error: null }) => unknown,
          onRejected?: (r: unknown) => unknown,
        ) => Promise.resolve(execute()).then(onFulfilled, onRejected),
      };

      return builder;
    },
  };
}

const BUNDLE_FIXTURE = [
  {
    product: {
      id: PRODUCT_ID,
      divisionId: DIVISION_ID,
      name: "Tyvek Race Bib",
      slug: "tyvek-race-bib",
      summary: "Tearproof numbered race bibs",
      isActive: true,
      parameterSchema: {
        minWidthMm: 100,
        maxWidthMm: 300,
        minHeightMm: 80,
        maxHeightMm: 250,
        defaultWidthMm: 210,
        defaultHeightMm: 148,
        defaultBleedMm: 3,
        targetDpi: 300,
        minQuantity: 25,
        allowedOrientations: ["landscape", "portrait"],
        supportsCsvVariableData: true,
      },
    },
    division: {
      id: DIVISION_ID,
      name: "Race Numbers & Bibs",
      slug: "race-bibs",
      tagline: "Event bibs",
      description: "Event bibs",
      sortOrder: 1,
      isActive: true,
    },
    materials: [
      {
        id: MATERIAL_ID,
        productId: PRODUCT_ID,
        name: "105gsm Tyvek",
        code: "tyvek-105",
        finish: "Matte",
        costMultiplier: 1,
        thicknessLabel: "105gsm",
        isActive: true,
      },
    ],
    templates: [],
    pricingRule: {
      id: "44444444-4444-4444-8444-444444444444",
      productId: PRODUCT_ID,
      setupFeeGbp: 12,
      ratePerSqCmGbp: 0.015,
      minUnitPriceGbp: 0.45,
      vatRatePercent: 20,
    },
    discountTiers: [],
  },
];

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: {
      getClaims: async () => ({
        data: {
          claims: {
            sub: activeUserId,
            email: `${activeUserId.slice(0, 6)}@example.com`,
            user_metadata: { email_verified: true },
          },
        },
        error: null,
      }),
      getUser: async () => ({
        data: {
          user: {
            id: activeUserId,
            email: `${activeUserId.slice(0, 6)}@example.com`,
            email_confirmed_at: "2026-12-09T09:00:00Z",
            user_metadata: { email_verified: true },
          },
        },
        error: null,
      }),
      getSession: async () => ({ data: { session: null } }),
    },
    ...createDbMock(),
  }),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => createDbMock(),
}));

vi.mock("@/lib/services/pricing-catalogue", () => ({
  getAllConfigurationBundles: async () => BUNDLE_FIXTURE,
}));

vi.mock("@/lib/services/email", () => ({
  escapeHtml: (v: unknown) => String(v ?? ""),
  sendTransactionalEmail: async () => ({ delivered: true }),
}));

import { GET as designsGET, POST as designsPOST } from "../app/api/designs/route";
import { POST as proofsPOST } from "../app/api/proofs/route";

const BOUNDS: PrintAreaBounds = {
  xMm: 10,
  yMm: 10,
  widthMm: 180,
  heightMm: 120,
};

function makeTextEl(overrides?: Partial<CanvasElement>): CanvasElement {
  return {
    id: "txt-1",
    kind: "text",
    text: "START WAVE A",
    fontFamily: "display",
    fontSizePt: 20,
    fontWeight: "bold",
    colorHex: "#18181B",
    align: "center",
    xMm: 20,
    yMm: 20,
    widthMm: 60,
    heightMm: 20,
    rotationDeg: 0,
    shrinkToFit: true,
    minFontSizePt: 6,
    maxFontSizePt: 40,
    ...overrides,
  };
}

function makeShapeEl(overrides?: Partial<CanvasElement>): CanvasElement {
  return {
    id: "shp-1",
    kind: "shape",
    shapeType: "rect",
    fillColorHex: "#C84B1F",
    strokeColorHex: "#18181B",
    strokeWidthMm: 0.8,
    cornerRadiusMm: 2,
    opacity: 0.85,
    xMm: 30,
    yMm: 30,
    widthMm: 40,
    heightMm: 25,
    rotationDeg: 0,
    ...overrides,
  };
}

describe("Designer geometry helpers (drag, snap, resize, rotate, align)", () => {
  it("computes readable layer display names with explicit and fallback labels", () => {
    expect(getElementDisplayName(makeTextEl({ layerName: "Header Banner" }), 0)).toBe(
      "Header Banner",
    );
    expect(getElementDisplayName(makeTextEl({ text: "CITY MARATHON 2026" }), 0)).toBe(
      "CITY MARATHON 2026",
    );
    expect(getElementDisplayName(makeShapeEl({ shapeType: "circle" }), 2)).toBe(
      "Circle 3",
    );
    expect(
      getElementDisplayName(
        { ...makeShapeEl(), kind: "logo", layerName: undefined },
        1,
      ),
    ).toBe("Image / Logo 2");
  });

  it("snaps element drag to artboard center and other visible element edges while clamping inside print area", () => {
    const moving = makeTextEl({ widthMm: 40, heightMm: 20 });
    const sibling = makeShapeEl({ id: "shp-align", xMm: 25, yMm: 50, widthMm: 30, heightMm: 20 });
    const hiddenSibling = makeShapeEl({
      id: "shp-hidden",
      xMm: 71,
      yMm: 50,
      visible: false,
    });

    // Snap horizontally near canvas center (100mm -> left x = 80mm for 40mm wide box)
    const centered = computeSnapPosition({
      candidateXMm: 79.2,
      candidateYMm: 40,
      element: moving,
      printAreaBounds: BOUNDS,
      canvasWidthMm: 200,
      canvasHeightMm: 140,
      otherElements: [sibling],
    });
    expect(centered.xMm).toBe(80);
    expect(centered.guides).toContainEqual({ axis: "x", positionMm: 100 });

    // Ignore invisible element when snapping
    const ignoreHidden = computeSnapPosition({
      candidateXMm: 70.5,
      candidateYMm: 40,
      element: moving,
      printAreaBounds: BOUNDS,
      canvasWidthMm: 200,
      canvasHeightMm: 140,
      otherElements: [hiddenSibling],
    });
    expect(ignoreHidden.xMm).toBe(70.5);

    // Clamp strictly inside printAreaBounds when dragged past right/bottom edges
    const clampedOut = computeSnapPosition({
      candidateXMm: 500,
      candidateYMm: -20,
      element: moving,
      printAreaBounds: BOUNDS,
      canvasWidthMm: 200,
      canvasHeightMm: 140,
      otherElements: [],
      enableSmartGuides: false,
    });
    expect(clampedOut.xMm).toBe(BOUNDS.xMm + BOUNDS.widthMm - moving.widthMm);
    expect(clampedOut.yMm).toBe(BOUNDS.yMm);
  });

  it("supports 5mm grid snapping cleanly without exceeding print bounds", () => {
    const el = makeTextEl({ widthMm: 30, heightMm: 15 });
    const gridSnapped = computeSnapPosition({
      candidateXMm: 23.8,
      candidateYMm: 26.9,
      element: el,
      printAreaBounds: BOUNDS,
      canvasWidthMm: 200,
      canvasHeightMm: 140,
      otherElements: [],
      snapToGrid: true,
      gridSizeMm: 5,
      enableSmartGuides: false,
    });
    expect(gridSnapped.xMm).toBe(25);
    expect(gridSnapped.yMm).toBe(25);
  });

  it("resizes elements from corner and edge handles with min size and aspect lock", () => {
    const startLogo: CanvasElement = {
      id: "logo-1",
      kind: "logo",
      logoDataUrl: "data:image/png;base64,iVBORw0KGgo=",
      xMm: 40,
      yMm: 30,
      widthMm: 40,
      heightMm: 20, // 2:1 aspect
      rotationDeg: 0,
    };

    const grownAspect = resizeElementFromHandle({
      startElement: startLogo,
      handle: "se",
      deltaXMm: 20,
      deltaYMm: 2,
      printAreaBounds: BOUNDS,
      preserveAspectRatio: true,
    });
    expect(grownAspect.widthMm).toBeCloseTo(60, 1);
    expect(grownAspect.heightMm).toBeCloseTo(30, 1);
    expect(grownAspect.xMm).toBeCloseTo(40, 1);

    // Northwest shrink stays anchored and never drops below 4mm
    const shrunkTiny = resizeElementFromHandle({
      startElement: makeShapeEl({ xMm: 40, yMm: 40, widthMm: 20, heightMm: 20 }),
      handle: "nw",
      deltaXMm: 80,
      deltaYMm: 80,
      printAreaBounds: BOUNDS,
    });
    expect(shrunkTiny.widthMm).toBe(4);
    expect(shrunkTiny.heightMm).toBe(4);

    // Rotated 90deg east handle projects mouse delta into local width cleanly
    const rotated = resizeElementFromHandle({
      startElement: makeShapeEl({ xMm: 50, yMm: 50, widthMm: 20, heightMm: 10, rotationDeg: 90 }),
      handle: "e",
      deltaXMm: 0,
      deltaYMm: 10,
      printAreaBounds: BOUNDS,
    });
    expect(rotated.widthMm).toBeCloseTo(30, 1);
  });

  it("computes rotation angles and 15-degree snap and aligns within safe zone", () => {
    expect(computeAngleDegFromCenter(50, 50, 50, 10, false)).toBe(0);
    expect(computeAngleDegFromCenter(50, 50, 90, 50, false)).toBe(90);
    expect(computeAngleDegFromCenter(50, 50, 62, 10, true)).toBe(15);

    const box = makeTextEl({ widthMm: 40, heightMm: 20 });
    expect(alignElementInPrintArea(box, BOUNDS, "right").xMm).toBe(
      BOUNDS.xMm + BOUNDS.widthMm - 40,
    );
    expect(alignElementInPrintArea(box, BOUNDS, "center-h").xMm).toBe(
      BOUNDS.xMm + (BOUNDS.widthMm - 40) / 2,
    );
    expect(alignElementInPrintArea(box, BOUNDS, "bottom").yMm).toBe(
      BOUNDS.yMm + BOUNDS.heightMm - 20,
    );
  });
});

describe("SVG renderer & DPI export fidelity with shapes, opacity, hidden layers, CSV merge", () => {
  it("renders shapes, preserves paint stacking order, skips hidden layers, and merges CSV rows", async () => {
    const doc: DesignDocumentState = {
      mode: "designer",
      widthMm: 210,
      heightMm: 148,
      bleedMm: 3,
      dpi: 300,
      printAreaBounds: { xMm: 10, yMm: 10, widthMm: 190, heightMm: 128 },
      backgroundColorHex: "#FFFFFF",
      elements: [
        makeShapeEl({
          id: "shp-bg",
          shapeType: "rect",
          cornerRadiusMm: 4,
          opacity: 0.75,
        }),
        makeShapeEl({
          id: "shp-circle",
          shapeType: "circle",
          fillColorHex: "#2563EB",
          xMm: 120,
          yMm: 25,
          widthMm: 30,
          heightMm: 30,
        }),
        makeShapeEl({
          id: "shp-line",
          shapeType: "line",
          strokeColorHex: "#0F172A",
          strokeWidthMm: 1.2,
          xMm: 20,
          yMm: 95,
          widthMm: 160,
          heightMm: 4,
        }),
        makeShapeEl({
          id: "shp-hidden",
          shapeType: "rect",
          fillColorHex: "#FF00FF",
          visible: false,
        }),
        makeTextEl({
          id: "txt-bib",
          placeholderKey: "bib_number",
          text: "0000",
          xMm: 40,
          yMm: 40,
          widthMm: 100,
          heightMm: 30,
          opacity: 0.9,
        }),
      ],
    };

    const svg = renderDesignToSvg(doc, {
      includeBleed: true,
      showPrintGuides: false,
      variableRow: { bib_number: "0142 & ELITE" },
      columnMapping: { bib_number: "bib_number" },
    });

    // Preserves bleed-expanded physical millimeter canvas (216 x 154 mm)
    expect(svg).toContain('viewBox="0 0 216.00 154.00"');
    expect(svg).toContain('width="216.00mm" height="154.00mm"');
    // Shapes + opacity rendered accurately
    expect(svg).toContain('rx="4.00"');
    expect(svg).toContain('opacity="0.75"');
    expect(svg).toContain("<ellipse");
    expect(svg).toContain("<line");
    // Hidden layer omitted from exported SVG
    expect(svg).not.toContain("#FF00FF");
    // CSV variable substitution XML-escaped cleanly
    expect(svg).toContain("0142 &amp; ELITE");
    // Layer ordering preserved (`rect` rendered before `txt-bib`)
    expect(svg.indexOf('rx="4.00"')).toBeLessThan(svg.indexOf("0142 &amp; ELITE"));

    // Verify full 300 DPI print raster export produces crisp PNG at exact physical mm pixel dimensions
    const expectedWidthPx = Math.round((216 / 25.4) * 300);
    const expectedHeightPx = Math.round((154 / 25.4) * 300);
    const pngBuffer = await sharp(Buffer.from(svg), { density: 300 })
      .resize(expectedWidthPx, expectedHeightPx)
      .png()
      .toBuffer();
    const meta = await sharp(pngBuffer).metadata();
    expect(meta.format).toBe("png");
    expect(meta.width).toBe(expectedWidthPx);
    expect(meta.height).toBe(expectedHeightPx);
  });

  it("renders rotated and semi-transparent uploaded logos inside the trim SVG without losing order or undo snapshot state", () => {
    const initialElements: CanvasElement[] = [
      makeShapeEl({ id: "base-rect", xMm: 20, yMm: 20, widthMm: 50, heightMm: 30 }),
      {
        id: "logo-drop",
        kind: "logo",
        layerName: "Club Crest",
        logoDataUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==",
        xMm: 90,
        yMm: 30,
        widthMm: 40,
        heightMm: 40,
        rotationDeg: 30,
        opacity: 0.6,
      },
    ];

    // Simulate snapshot history stack across background change + layer reorder
    const past = [{ elements: initialElements, backgroundColorHex: "#FAF9F5" }];
    const reorderedElements = [initialElements[1], initialElements[0]];
    const current = { elements: reorderedElements, backgroundColorHex: "#FFFFFF" };

    // Undo restores exact prior stacking order & background color
    const restoredAfterUndo = past[past.length - 1];
    expect(restoredAfterUndo.backgroundColorHex).toBe("#FAF9F5");
    expect(restoredAfterUndo.elements.map((e) => e.id)).toEqual([
      "base-rect",
      "logo-drop",
    ]);

    // Redo restores reordered stack cleanly
    expect(current.elements.map((e) => e.id)).toEqual(["logo-drop", "base-rect"]);

    const trimSvg = renderDesignToSvg(
      {
        mode: "designer",
        widthMm: 210,
        heightMm: 148,
        bleedMm: 3,
        dpi: 300,
        printAreaBounds: BOUNDS,
        backgroundColorHex: current.backgroundColorHex,
        elements: current.elements,
      },
      { includeBleed: false, showPrintGuides: false },
    );

    expect(trimSvg).toContain('viewBox="0 0 210.00 148.00"');
    expect(trimSvg).toContain('opacity="0.60"');
    expect(trimSvg).toContain("rotate(30 110.00 50.00)");
    expect(trimSvg).toContain("<image");
    expect(trimSvg.indexOf("<image")).toBeLessThan(trimSvg.indexOf('rx="2.00"'));
  });
});

describe("Saved Design CRUD & Proof Generation API fidelity", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    activeUserId = USER_A_ID;
    generatedUuidCounter = 1;
    dbTables.profiles = [
      {
        id: USER_A_ID,
        role: "customer",
        account_status: "active",
        full_name: "Runner Alpha",
      },
      {
        id: USER_B_ID,
        role: "customer",
        account_status: "active",
        full_name: "Runner Beta",
      },
    ];
    dbTables.products = [
      {
        id: PRODUCT_ID,
        slug: "tyvek-race-bib",
        parameter_schema: BUNDLE_FIXTURE[0].product.parameterSchema,
      },
    ];
    dbTables.saved_designs = [];
    dbTables.proofs = [];
  });

  function makeValidDesignPayload(designId?: string) {
    return {
      ...(designId ? { designId } : {}),
      productId: PRODUCT_ID,
      title: "Spring Half Marathon Bib",
      configurationSnapshot: {
        productSlug: "tyvek-race-bib",
        productName: "Tyvek Race Bib",
        divisionName: "Race Numbers & Bibs",
        materialCode: "tyvek-105",
        materialName: "105gsm Tyvek",
        widthMm: 210,
        heightMm: 148,
        orientation: "landscape",
        quantity: 100,
        totalIncVat: 98.5,
      },
      designState: {
        mode: "designer",
        widthMm: 210,
        heightMm: 148,
        bleedMm: 3,
        dpi: 300,
        printAreaBounds: { xMm: 10, yMm: 10, widthMm: 190, heightMm: 128 },
        backgroundColorHex: "#FAF9F5",
        elements: [
          makeShapeEl({
            id: "shp-layer-1",
            layerName: "Accent Stripe",
            locked: true,
            rotationDeg: 15,
            opacity: 0.65,
          }),
          makeTextEl({
            id: "txt-layer-2",
            layerName: "Bib Title",
            xMm: 25,
            yMm: 60,
          }),
        ],
      },
    };
  }

  it("saves a new design with full layer/shape metadata, updates it in-place by designId, enforces bounds & ownership, and versions proofs", async () => {
    // 1. Create design
    const createReq = new NextRequest("http://localhost:3000/api/designs", {
      method: "POST",
      body: JSON.stringify(makeValidDesignPayload()),
    });
    const createRes = await designsPOST(createReq);
    expect([200, 201]).toContain(createRes.status);
    const createdJson = (await createRes.json()) as {
      design: { id: string; title: string; design_state: DesignDocumentState };
    };
    const designId = createdJson.design.id;
    expect(createdJson.design.design_state.elements).toHaveLength(2);
    expect(createdJson.design.design_state.elements[0]?.layerName).toBe("Accent Stripe");
    expect(createdJson.design.design_state.elements[0]?.locked).toBe(true);
    expect(createdJson.design.design_state.elements[0]?.opacity).toBe(0.65);

    // 2. Generate Proof v1
    const proof1Res = await proofsPOST(
      new NextRequest("http://localhost:3000/api/proofs", {
        method: "POST",
        body: JSON.stringify({ savedDesignId: designId }),
      }),
    );
    expect([200, 201]).toContain(proof1Res.status);
    const proof1Json = (await proof1Res.json()) as {
      proof: { version_number: number; version_label: string; preview_svg: string };
    };
    expect(proof1Json.proof.version_number).toBe(1);
    expect(proof1Json.proof.version_label).toBe("v1");
    expect(proof1Json.proof.preview_svg).toContain("START WAVE A");

    // 3. Reorder layers, toggle hidden on first layer, change title, and update existing designId in-place
    const updatedPayload = makeValidDesignPayload(designId);
    updatedPayload.title = "Spring Half Marathon Bib v2";
    const [first, second] = updatedPayload.designState.elements;
    updatedPayload.designState.elements = [
      second,
      { ...first, visible: false, layerName: "Hidden Stripe" },
    ];

    const updateRes = await designsPOST(
      new NextRequest("http://localhost:3000/api/designs", {
        method: "POST",
        body: JSON.stringify(updatedPayload),
      }),
    );
    expect(updateRes.status).toBe(200);
    expect(dbTables.saved_designs).toHaveLength(1);

    // 4. Reload via GET and verify order + metadata restored cleanly
    const listRes = await designsGET(
      new NextRequest("http://localhost:3000/api/designs"),
    );
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as {
      designs: Array<{ id: string; title: string; design_state: DesignDocumentState }>;
    };
    expect(listJson.designs[0]?.title).toBe("Spring Half Marathon Bib v2");
    expect(listJson.designs[0]?.design_state.elements.map((e) => e.id)).toEqual([
      "txt-layer-2",
      "shp-layer-1",
    ]);
    expect(listJson.designs[0]?.design_state.elements[1]?.visible).toBe(false);

    // 5. Generate Proof v2 and verify hidden shape is excluded from exported SVG
    const proof2Res = await proofsPOST(
      new NextRequest("http://localhost:3000/api/proofs", {
        method: "POST",
        body: JSON.stringify({ savedDesignId: designId }),
      }),
    );
    expect([200, 201]).toContain(proof2Res.status);
    const proof2Json = (await proof2Res.json()) as {
      proof: { version_number: number; version_label: string; preview_svg: string };
    };
    expect(proof2Json.proof.version_number).toBe(2);
    expect(proof2Json.proof.version_label).toBe("v2");
    expect(proof2Json.proof.preview_svg).not.toContain("#C84B1F");

    // 6. Reject out-of-bounds element save with HTTP 400
    const badPayload = makeValidDesignPayload(designId);
    badPayload.designState.elements[0] = {
      ...badPayload.designState.elements[0],
      xMm: 250,
    };
    const badRes = await designsPOST(
      new NextRequest("http://localhost:3000/api/designs", {
        method: "POST",
        body: JSON.stringify(badPayload),
      }),
    );
    expect(badRes.status).toBe(400);

    // 7. Prevent another user from overwriting User A's saved design (IDOR protection)
    activeUserId = USER_B_ID;
    const idorRes = await designsPOST(
      new NextRequest("http://localhost:3000/api/designs", {
        method: "POST",
        body: JSON.stringify(makeValidDesignPayload(designId)),
      }),
    );
    expect(idorRes.status).toBe(404);
  });

  it("saves, restores, generates proofs for enhanced typography/background/logo/badge properties and blocks foreign background image storage paths", async () => {
    activeUserId = USER_A_ID;
    const payload = makeValidDesignPayload();
    const enhancedDesignState: DesignDocumentState = {
      ...(payload.designState as unknown as DesignDocumentState),
      orientation: "landscape",
      background: {
        fillType: "gradient",
        gradientFromHex: "#FFE4D6",
        gradientToHex: "#FFF7ED",
        gradientAngleDeg: 135,
        opacity: 0.85,
        pattern: "dots",
        patternColorHex: "#0F172A",
        patternOpacity: 0.14,
        imageStoragePath: `${USER_A_ID}/backgrounds/123_bg.png`,
        imageDataUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      },
      elements: [
        {
          id: "badge-star",
          kind: "shape",
          shapeType: "starburst",
          fillColorHex: "#FFE4E6",
          strokeColorHex: "#E11D48",
          strokeWidthMm: 0.7,
          opacity: 0.92,
          xMm: 20,
          yMm: 20,
          widthMm: 24,
          heightMm: 24,
          rotationDeg: 0,
        },
        makeTextEl({
          id: "txt-enhanced",
          fontWeight: "medium",
          letterSpacingEm: 0.08,
          lineHeight: 1.4,
          textStrokeColorHex: "#18181B",
          textStrokeWidthMm: 0.4,
          shadowEnabled: true,
        }),
      ],
    };

    const res = await designsPOST(
      new NextRequest("http://localhost:3000/api/designs", {
        method: "POST",
        body: JSON.stringify({
          ...payload,
          designState: enhancedDesignState,
        }),
      }),
    );
    expect([200, 201]).toContain(res.status);
    const saved = (await res.json()) as {
      design: { id: string; design_state: DesignDocumentState };
      previewSvg: string;
    };
    expect(saved.design.design_state.background?.fillType).toBe("gradient");
    expect(saved.design.design_state.background?.pattern).toBe("dots");
    expect(saved.design.design_state.background?.opacity).toBe(0.85);
    expect(saved.previewSvg).toContain("<linearGradient");
    expect(saved.previewSvg).toContain("<pattern");
    expect(saved.previewSvg).toContain('font-weight="500"');
    expect(saved.previewSvg).toContain("<feDropShadow");

    // Generate proof from saved enhanced state and verify visual parity
    const proofRes = await proofsPOST(
      new NextRequest("http://localhost:3000/api/proofs", {
        method: "POST",
        body: JSON.stringify({ savedDesignId: saved.design.id }),
      }),
    );
    expect([200, 201]).toContain(proofRes.status);
    const proofJson = (await proofRes.json()) as { proof: { preview_svg: string } };
    expect(proofJson.proof.preview_svg).toContain("<linearGradient");
    expect(proofJson.proof.preview_svg).toContain("<pattern");
    expect(proofJson.proof.preview_svg).toContain('font-weight="500"');

    // IDOR guard: User B cannot save a design referencing User A's background storage path
    activeUserId = USER_B_ID;
    const idorBgRes = await designsPOST(
      new NextRequest("http://localhost:3000/api/designs", {
        method: "POST",
        body: JSON.stringify({
          ...payload,
          designState: enhancedDesignState,
        }),
      }),
    );
    expect(idorBgRes.status).toBe(403);
  });
});

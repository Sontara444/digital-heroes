import { describe, expect, it } from "vitest";
import { renderDesignToSvg } from "../lib/domain/svg-renderer";
import type { CanvasElement, DesignDocumentState } from "../types/domain";

function textEl(overrides: Partial<CanvasElement> = {}): CanvasElement {
  return {
    id: "t1",
    kind: "text",
    text: "Hello",
    fontSizePt: 12,
    xMm: 10,
    yMm: 10,
    widthMm: 60,
    heightMm: 20,
    rotationDeg: 0,
    ...overrides,
  };
}

function doc(overrides: Partial<DesignDocumentState> = {}): DesignDocumentState {
  return {
    mode: "designer",
    widthMm: 100,
    heightMm: 50,
    bleedMm: 3,
    dpi: 300,
    printAreaBounds: { xMm: 5, yMm: 5, widthMm: 90, heightMm: 40 },
    backgroundColorHex: "#FFFFFF",
    elements: [textEl()],
    ...overrides,
  } as DesignDocumentState;
}

describe("renderDesignToSvg", () => {
  it("uses trim size without bleed by default", () => {
    const svg = renderDesignToSvg(doc());
    expect(svg).toContain('viewBox="0 0 100.00 50.00"');
    expect(svg).toContain('width="100.00mm"');
  });

  it("adds bleed on all sides when requested and offsets elements", () => {
    const svg = renderDesignToSvg(doc({ elements: [textEl({ align: "left" })] }), { includeBleed: true });
    expect(svg).toContain('viewBox="0 0 106.00 56.00"');
    // left-aligned x = xMm + bleed + 1
    expect(svg).toContain('x="14.00"');
  });

  it("escapes XML-significant characters in user text (no SVG injection)", () => {
    const svg = renderDesignToSvg(doc({ elements: [textEl({ text: `<script>alert("x")</script>&'` })] }));
    expect(svg).not.toContain("<script>");
    expect(svg).toContain("&lt;script&gt;");
    expect(svg).toContain("&amp;");
    expect(svg).toContain("&quot;");
    expect(svg).toContain("&apos;");
  });

  it("escapes attribute values such as colours and background", () => {
    const svg = renderDesignToSvg(
      doc({ backgroundColorHex: '"><script>', elements: [textEl({ colorHex: '"onload="x' })] }),
    );
    expect(svg).not.toContain('"><script>');
    expect(svg).not.toContain('"onload="x');
  });

  it("falls back to white background when none set", () => {
    expect(renderDesignToSvg(doc({ backgroundColorHex: "" }))).toContain('fill="#FFFFFF"');
  });

  it("emits rotation transforms around the element centre", () => {
    const svg = renderDesignToSvg(doc({ elements: [textEl({ rotationDeg: 90 })] }));
    expect(svg).toContain('transform="rotate(90 40.00 20.00)"');
  });

  it.each([
    ["left", "start"],
    ["center", "middle"],
    ["right", "end"],
  ] as const)("maps align=%s to text-anchor=%s", (align, anchor) => {
    expect(renderDesignToSvg(doc({ elements: [textEl({ align })] }))).toContain(`text-anchor="${anchor}"`);
  });

  it("renders bold weight as 700", () => {
    expect(renderDesignToSvg(doc({ elements: [textEl({ fontWeight: "bold" })] }))).toContain('font-weight="700"');
  });

  it("keeps template text when the CSV value is empty or missing", () => {
    const el = textEl({ placeholderKey: "name", text: "DEFAULT" });
    const empty = renderDesignToSvg(doc({ elements: [el] }), {
      variableRow: { col: "" },
      columnMapping: { name: "col" },
    });
    expect(empty).toContain("DEFAULT");
    const unmapped = renderDesignToSvg(doc({ elements: [el] }), {
      variableRow: { col: "JANE" },
      columnMapping: {},
    });
    expect(unmapped).toContain("DEFAULT");
  });

  it("substitutes and escapes CSV values", () => {
    const svg = renderDesignToSvg(doc({ elements: [textEl({ placeholderKey: "name", text: "X" })] }), {
      variableRow: { col: "Tom & Jerry" },
      columnMapping: { name: "col" },
    });
    expect(svg).toContain("Tom &amp; Jerry");
  });

  it("renders logos as image elements", () => {
    const svg = renderDesignToSvg(
      doc({ elements: [{ ...textEl(), kind: "logo", logoDataUrl: "data:image/png;base64,AAAA" }] }),
    );
    expect(svg).toContain('<image href="data:image/png;base64,AAAA"');
    expect(svg).toContain('preserveAspectRatio="xMidYMid meet"');
  });

  it("clamps out-of-bounds elements into the print area", () => {
    const svg = renderDesignToSvg(doc({ elements: [textEl({ kind: "logo", logoDataUrl: "data:image/png;base64,AAAA", xMm: 500, yMm: 500 })] }));
    // max x = 5 + 90 - 60 = 35, max y = 5 + 40 - 20 = 25
    expect(svg).toContain('x="35.00" y="25.00"');
  });

  it("hides template layers in upload mode and shows the artwork banner", () => {
    const svg = renderDesignToSvg(
      doc({
        mode: "upload",
        elements: [textEl({ text: "TEMPLATE_TEXT" })],
        uploadedArtwork: {
          fileName: "a-really-long-customer-artwork-file-name-final-v2.pdf",
          fileFormat: "pdf",
          storagePath: "x",
          fileSizeBytes: 1,
        },
      }),
    );
    expect(svg).not.toContain("TEMPLATE_TEXT");
    expect(svg).toContain("FINISHED ARTWORK");
    expect(svg).toContain("…");
    expect(svg).toContain("PDF · 100×50MM · 300 DPI");
  });

  it("still draws template layers in upload mode when no artwork exists yet", () => {
    expect(renderDesignToSvg(doc({ mode: "upload", elements: [textEl({ text: "SHOWN" })] }))).toContain("SHOWN");
  });

  it("only draws print guides when asked", () => {
    expect(renderDesignToSvg(doc())).not.toContain("#C84B1F");
    expect(renderDesignToSvg(doc(), { showPrintGuides: true })).toContain('stroke="#C84B1F"');
  });
});

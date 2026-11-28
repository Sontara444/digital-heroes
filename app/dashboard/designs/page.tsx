import Link from "next/link";
import { Palette, PenLine, Plus } from "lucide-react";
import { requireCustomerUser } from "@/lib/auth/session";
import { getCustomerSavedDesigns } from "@/lib/services/customer-portal";
import { formatDate } from "@/lib/format";
import { Card, EmptyState, PageHeader } from "@/components/ui/Panel";
import { buttonClasses } from "@/components/ui/Button";
import { DesignPreview } from "@/components/dashboard/DesignPreview";

export const metadata = { title: "Saved designs" };

function ReadinessMeter({ score }: { score: number }) {
  const clamped = Math.max(0, Math.min(100, score));
  const tone = clamped >= 90 ? "bg-emerald-500" : clamped >= 60 ? "bg-amber-500" : "bg-red-500";
  return (
    <div>
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-500">Print readiness</span>
        <span className="font-medium text-slate-900 tabular-nums">{clamped}/100</span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${clamped}%` }} />
      </div>
    </div>
  );
}

export default async function SavedDesignsPage() {
  const { userId } = await requireCustomerUser();
  const savedDesigns = await getCustomerSavedDesigns(userId);

  return (
    <>
      <PageHeader
        title="Saved designs"
        description="Artwork saved from the online designer. Open one to edit it or submit a new proof."
        actions={
          <Link href="/designer" className={buttonClasses("primary", "md")}>
            <Plus className="h-4 w-4" />
            New design
          </Link>
        }
      />

      {savedDesigns.length === 0 ? (
        <Card>
          <EmptyState
            icon={Palette}
            title="No saved designs"
            description="Designs you save in the online designer will be kept here so you can reuse them anytime."
            action={
              <Link href="/designer" className={buttonClasses("primary", "md")}>
                Open designer
              </Link>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {savedDesigns.map((design) => (
            <Card key={design.id} className="group flex flex-col overflow-hidden">
              <DesignPreview svg={design.previewSvg} className="h-48 border-b border-slate-100" />
              <div className="flex flex-1 flex-col p-4">
                <h3 className="truncate text-sm font-semibold text-slate-900">{design.title}</h3>
                <p className="mt-0.5 truncate text-xs text-slate-500">
                  {design.productName} · Saved {formatDate(design.createdAt)}
                </p>

                <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
                  <div className="rounded-lg bg-slate-50 px-2.5 py-1.5">
                    <dt className="text-slate-500">Size</dt>
                    <dd className="truncate font-medium text-slate-900">
                      {design.widthMm}×{design.heightMm}mm
                    </dd>
                  </div>
                  <div className="rounded-lg bg-slate-50 px-2.5 py-1.5">
                    <dt className="text-slate-500">Material</dt>
                    <dd className="truncate font-medium text-slate-900" title={design.materialName}>
                      {design.materialName}
                    </dd>
                  </div>
                  <div className="rounded-lg bg-slate-50 px-2.5 py-1.5">
                    <dt className="text-slate-500">Qty</dt>
                    <dd className="font-medium text-slate-900">
                      {design.quantity.toLocaleString("en-GB")}
                    </dd>
                  </div>
                </dl>

                <div className="mt-4">
                  <ReadinessMeter score={design.readinessScore} />
                  <p className="mt-1.5 text-[11px] text-slate-400">
                    {design.dpi} DPI · {design.bleedMm}mm bleed
                  </p>
                </div>

                <div className="mt-auto pt-4">
                  <Link
                    href={`/designer?designId=${design.id}`}
                    className={buttonClasses("secondary", "md", "w-full")}
                  >
                    <PenLine className="h-4 w-4" />
                    Open in designer
                  </Link>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

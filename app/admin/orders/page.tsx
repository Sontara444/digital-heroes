import { FileSpreadsheet } from "lucide-react";
import { requireAdminUser } from "@/lib/auth/session";
import { getAdminJobs } from "@/lib/services/admin-console";
import { PageHeader } from "@/components/ui/Panel";
import { PIPELINE_STAGES } from "@/components/ui/StatusBadge";
import { buttonClasses } from "@/components/ui/Button";
import { AdminOrdersManager } from "@/components/admin/AdminOrdersManager";
import type { PipelineStage } from "@/types/domain";

export const metadata = { title: "Orders & files" };

export default async function AdminOrdersPage(props: PageProps<"/admin/orders">) {
  const [, searchParams] = await Promise.all([requireAdminUser(), props.searchParams]);
  const jobs = await getAdminJobs();
  const stage = PIPELINE_STAGES.find((s) => s === searchParams.stage) as PipelineStage | undefined;

  return (
    <>
      <PageHeader
        title="Orders & files"
        description="Move jobs through production, download print-ready bundles and archive completed work."
        actions={
          <a href="/api/admin/export/xero" className={buttonClasses("secondary", "md")}>
            <FileSpreadsheet className="h-4 w-4" />
            Export Xero CSV
          </a>
        }
      />
      <AdminOrdersManager key={stage ?? "ALL"} jobs={jobs} initialStage={stage} />
    </>
  );
}

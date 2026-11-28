import type { Metadata } from "next";
import { requireAdminUser } from "@/lib/auth/session";
import { getAdminOpenJobCount } from "@/lib/services/admin-console";
import { AppShell } from "@/components/layout/AppShell";

export const metadata: Metadata = {
  title: { default: "Admin", template: "%s · Digital Heroes Admin" },
};

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  // The badge is a head-only count query; it runs alongside the role check and is
  // never rendered unless requireAdminUser() passes (it redirects otherwise).
  const [{ profile }, openJobs] = await Promise.all([
    requireAdminUser(),
    getAdminOpenJobCount(),
  ]);

  return (
    <AppShell
      variant="admin"
      user={{ name: profile.fullName ?? profile.email, email: profile.email }}
      badges={{ "/admin/orders": openJobs }}
    >
      {children}
    </AppShell>
  );
}

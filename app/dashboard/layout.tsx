import type { Metadata } from "next";
import { requireCustomerUser } from "@/lib/auth/session";
import { getCustomerPendingProofCount } from "@/lib/services/customer-portal";
import { AppShell } from "@/components/layout/AppShell";

export const metadata: Metadata = {
  title: { default: "Dashboard", template: "%s · Digital Heroes" },
};

export default async function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  const { profile, userId } = await requireCustomerUser();
  const pendingProofs = await getCustomerPendingProofCount(userId);

  return (
    <AppShell
      variant="customer"
      user={{ name: profile.fullName ?? profile.email, email: profile.email }}
      badges={{ "/dashboard/proofs": pendingProofs }}
    >
      {children}
    </AppShell>
  );
}

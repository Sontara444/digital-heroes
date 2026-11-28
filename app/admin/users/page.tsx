import { requireAdminUser } from "@/lib/auth/session";
import { getAdminUsers } from "@/lib/services/admin-console";
import { PageHeader } from "@/components/ui/Panel";
import { AdminUsersManager } from "@/components/admin/AdminUsersManager";

export const metadata = { title: "Users" };

export default async function AdminUsersPage() {
  const { userId } = await requireAdminUser();
  const users = await getAdminUsers();

  return (
    <>
      <PageHeader
        title="Users"
        description="Manage customer and administrator accounts, roles and access."
      />
      <AdminUsersManager users={users} currentUserId={userId} />
    </>
  );
}

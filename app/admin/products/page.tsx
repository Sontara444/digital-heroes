import { requireAdminUser } from "@/lib/auth/session";
import { getAdminProducts } from "@/lib/services/admin-console";
import { PageHeader } from "@/components/ui/Panel";
import { AdminProductsManager } from "@/components/admin/AdminProductsManager";

export const metadata = { title: "Products & pricing" };

export default async function AdminProductsPage() {
  await requireAdminUser();
  const products = await getAdminProducts();

  return (
    <>
      <PageHeader
        title="Products & pricing"
        description="Control which products are live in the storefront and tune the pricing rule behind each one."
      />
      <AdminProductsManager products={products} />
    </>
  );
}

import Link from "next/link";
import { Plus } from "lucide-react";
import { requireCustomerUser } from "@/lib/auth/session";
import { getCustomerOrders } from "@/lib/services/customer-portal";
import { PageHeader } from "@/components/ui/Panel";
import { buttonClasses } from "@/components/ui/Button";
import { CustomerOrdersTable } from "@/components/dashboard/CustomerOrdersTable";

export const metadata = { title: "Orders" };

export default async function CustomerOrdersPage(props: PageProps<"/dashboard/orders">) {
  const [{ userId }, searchParams] = await Promise.all([
    requireCustomerUser(),
    props.searchParams,
  ]);
  const orders = await getCustomerOrders(userId);
  const order = typeof searchParams.order === "string" ? searchParams.order : undefined;

  return (
    <>
      <PageHeader
        title="Orders"
        description="Every order you've placed, with invoices and one-click reorder from your approved proofs."
        actions={
          <Link href="/configure" className={buttonClasses("primary", "md")}>
            <Plus className="h-4 w-4" />
            New order
          </Link>
        }
      />
      <CustomerOrdersTable
        orders={orders}
        highlightedOrderNumber={order}
        justPaid={searchParams.paid === "1"}
        paymentCancelled={searchParams.cancelled === "1"}
      />
    </>
  );
}

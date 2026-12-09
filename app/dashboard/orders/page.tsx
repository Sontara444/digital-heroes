import Link from "next/link";
import { Plus } from "lucide-react";
import { requireCustomerUser } from "@/lib/auth/session";
import { getCustomerOrders } from "@/lib/services/customer-portal";
import { verifyStripeCheckoutReturn } from "@/lib/services/stripe-webhook";
import { PageHeader } from "@/components/ui/Panel";
import { buttonClasses } from "@/components/ui/Button";
import { CustomerOrdersTable } from "@/components/dashboard/CustomerOrdersTable";

export const metadata = { title: "Orders" };

export default async function CustomerOrdersPage(props: PageProps<"/dashboard/orders">) {
  const [{ userId }, searchParams] = await Promise.all([
    requireCustomerUser(),
    props.searchParams,
  ]);

  const order = typeof searchParams.order === "string" ? searchParams.order : undefined;
  const sessionId =
    typeof searchParams.session_id === "string" ? searchParams.session_id : undefined;

  const verifyResult =
    sessionId && sessionId.startsWith("cs_")
      ? await verifyStripeCheckoutReturn({
          sessionId,
          userId,
          orderNumber: order,
          stripeKey: process.env.STRIPE_SECRET_KEY,
        })
      : undefined;

  const orders = await getCustomerOrders(userId);
  const returnedFromCheckout = Boolean(sessionId && sessionId.startsWith("cs_"));

  return (
    <>
      <PageHeader
        title="Orders"
        description="Every order you've placed, with verified payment status, VAT receipts and one-click reorder."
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
        returnedFromCheckout={returnedFromCheckout}
        checkoutSessionId={sessionId}
        checkoutVerifyStatus={verifyResult?.status}
        paymentCancelled={searchParams.cancelled === "1"}
      />
    </>
  );
}

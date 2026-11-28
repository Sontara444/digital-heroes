import { requireCustomerUser } from "@/lib/auth/session";
import { getCustomerProofs } from "@/lib/services/customer-portal";
import { PageHeader } from "@/components/ui/Panel";
import { CustomerProofsBoard } from "@/components/dashboard/CustomerProofsBoard";

export const metadata = { title: "Proofs" };

export default async function CustomerProofsPage() {
  const { userId } = await requireCustomerUser();
  const proofs = await getCustomerProofs(userId);

  return (
    <>
      <PageHeader
        title="Proofs"
        description="Review each proof version before it goes to print. Approving a proof unlocks checkout and locks the artwork."
      />
      <CustomerProofsBoard proofs={proofs} />
    </>
  );
}

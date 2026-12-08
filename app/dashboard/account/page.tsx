import { requireCustomerUser } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { Card, CardHeader, PageHeader } from "@/components/ui/Panel";
import { Badge } from "@/components/ui/Badge";
import { AccountSettingsForm } from "@/components/dashboard/AccountSettingsForm";
import { SignOutButton } from "@/components/auth/SignOutButton";

export const metadata = { title: "Account" };

export default async function AccountPage() {
  const { profile, emailVerified } = await requireCustomerUser();

  return (
    <>
      <PageHeader title="Account" description="Manage your contact details and session." />

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <AccountSettingsForm profile={profile} emailVerified={emailVerified} />
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Account summary" />
            <dl className="divide-y divide-slate-100 text-sm">
              <div className="flex items-center justify-between gap-3 px-5 py-3">
                <dt className="text-slate-500">Status</dt>
                <dd>
                  <Badge tone={profile.accountStatus === "active" ? "success" : "warning"} dot>
                    {profile.accountStatus[0].toUpperCase() + profile.accountStatus.slice(1)}
                  </Badge>
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 px-5 py-3">
                <dt className="text-slate-500">Email verification</dt>
                <dd>
                  <Badge tone={emailVerified ? "success" : "warning"} dot>
                    {emailVerified ? "Verified" : "Unverified"}
                  </Badge>
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 px-5 py-3">
                <dt className="text-slate-500">Account type</dt>
                <dd className="font-medium text-slate-900">Customer</dd>
              </div>
              <div className="flex items-center justify-between gap-3 px-5 py-3">
                <dt className="text-slate-500">Member since</dt>
                <dd className="font-medium text-slate-900">{formatDate(profile.createdAt)}</dd>
              </div>
            </dl>
          </Card>

          <Card>
            <CardHeader
              title="Session"
              description="Sign out of Digital Heroes on this device."
            />
            <div className="p-5">
              <SignOutButton />
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}

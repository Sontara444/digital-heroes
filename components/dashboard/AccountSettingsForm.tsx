"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Profile } from "@/types/domain";
import { Card, CardHeader, INPUT_CLASS } from "@/components/ui/Panel";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";

export function AccountSettingsForm({
  profile,
  emailVerified = true,
}: {
  profile: Profile;
  emailVerified?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [fullName, setFullName] = useState(profile.fullName ?? "");
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [saving, setSaving] = useState(false);

  const dirty = fullName !== (profile.fullName ?? "") || phone !== (profile.phone ?? "");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/account/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName, phone }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast.error("Update failed", data.error ?? "Could not save profile changes.");
        return;
      }
      toast.success("Profile updated", "Your contact details have been saved.");
      router.refresh();
    } catch {
      toast.error("Network error", "Could not update profile right now.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title="Contact details"
        description="Used on your invoices and for proof and delivery notifications."
      />
      <form onSubmit={save}>
        <div className="grid gap-5 p-5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label htmlFor="acct-email" className="block text-sm font-medium text-slate-700">
                Email address
              </label>
              <Badge tone={emailVerified ? "success" : "warning"} dot>
                {emailVerified ? "Verified" : "Unverified"}
              </Badge>
            </div>
            <input id="acct-email" disabled value={profile.email} className={INPUT_CLASS} />
            <p className="mt-1.5 text-xs text-slate-500">
              Your sign-in email can&apos;t be changed here. Contact support if you need to update it.
            </p>
          </div>
          <div>
            <label htmlFor="acct-name" className="mb-1.5 block text-sm font-medium text-slate-700">
              Full name
            </label>
            <input
              id="acct-name"
              required
              autoComplete="name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
          <div>
            <label htmlFor="acct-phone" className="mb-1.5 block text-sm font-medium text-slate-700">
              Phone <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <input
              id="acct-phone"
              type="tel"
              autoComplete="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+44 7700 900000"
              className={INPUT_CLASS}
            />
          </div>
        </div>
        <div className="flex items-center justify-end gap-3 border-t border-slate-100 bg-slate-50/60 px-5 py-3">
          <Button
            type="button"
            variant="ghost"
            size="md"
            disabled={!dirty || saving}
            onClick={() => {
              setFullName(profile.fullName ?? "");
              setPhone(profile.phone ?? "");
            }}
          >
            Discard
          </Button>
          <Button
            type="submit"
            variant="dark"
            size="md"
            loading={saving}
            loadingText="Saving…"
            disabled={!dirty}
          >
            Save changes
          </Button>
        </div>
      </form>
    </Card>
  );
}

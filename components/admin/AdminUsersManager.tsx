"use client";

import { useMemo, useState } from "react";
import { Loader2, Search, Users } from "lucide-react";
import { formatDate, initials } from "@/lib/format";
import type { AdminUserRecord } from "@/lib/services/admin-console";
import { Card, EmptyState, INPUT_CLASS, SELECT_CLASS, TABLE } from "@/components/ui/Panel";
import { ConfirmDialog, type ConfirmTone } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/ToastProvider";

type UserPatch = {
  role?: AdminUserRecord["role"];
  accountStatus?: AdminUserRecord["accountStatus"];
};

interface PendingChange {
  user: AdminUserRecord;
  patch: UserPatch;
  title: string;
  description: string;
  tone: ConfirmTone;
}

export function AdminUsersManager({
  users: initialUsers,
  currentUserId,
}: {
  users: AdminUserRecord[];
  currentUserId: string;
}) {
  const toast = useToast();
  const [users, setUsers] = useState(initialUsers);
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | AdminUserRecord["role"]>("all");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingChange | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== "all" && u.role !== roleFilter) return false;
      if (!q) return true;
      return u.email.toLowerCase().includes(q) || (u.fullName ?? "").toLowerCase().includes(q);
    });
  }, [users, query, roleFilter]);

  async function applyPatch(user: AdminUserRecord, patch: UserPatch) {
    setBusyId(user.id);
    try {
      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: user.id, ...patch }),
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        toast.error("User update failed", data.error ?? "Could not update user.");
        return;
      }
      setUsers((prev) => prev.map((u) => (u.id === user.id ? { ...u, ...patch } : u)));
      setPending(null);
      toast.success("User updated", `${user.email} has been updated.`);
    } catch {
      toast.error("Network error", "Could not update user right now.");
    } finally {
      setBusyId(null);
    }
  }

  function requestPatch(user: AdminUserRecord, patch: UserPatch) {
    if (patch.role === "admin" && user.role !== "admin") {
      setPending({
        user,
        patch,
        title: `Grant admin access to ${user.email}?`,
        description:
          "Administrators can view all orders, download production files, and manage user accounts.",
        tone: "warning",
      });
      return;
    }
    if (patch.accountStatus === "suspended" && user.accountStatus !== "suspended") {
      setPending({
        user,
        patch,
        title: `Suspend ${user.email}?`,
        description:
          "Suspended users cannot sign in, place orders or use account tools until reactivated.",
        tone: "danger",
      });
      return;
    }
    void applyPatch(user, patch);
  }

  return (
    <>
      <Card>
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name or email"
              aria-label="Search users"
              className={`${INPUT_CLASS} pl-9`}
            />
          </div>
          <select
            aria-label="Filter by role"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as typeof roleFilter)}
            className={`${SELECT_CLASS} sm:w-44`}
          >
            <option value="all">All roles</option>
            <option value="customer">Customers</option>
            <option value="admin">Admins</option>
          </select>
        </div>

        {filtered.length === 0 ? (
          <EmptyState icon={Users} title="No users found" description="Try a different search or role filter." />
        ) : (
          <>
            <div className={TABLE.wrapper}>
              <table className={TABLE.table}>
                <thead className="bg-slate-50/60">
                  <tr>
                    <th className={TABLE.th}>User</th>
                    <th className={TABLE.th}>Role</th>
                    <th className={TABLE.th}>Status</th>
                    <th className={TABLE.th}>Joined</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((u) => {
                    const busy = busyId === u.id;
                    const isSelf = u.id === currentUserId;
                    return (
                      <tr key={u.id} className={TABLE.row}>
                        <td className={TABLE.td}>
                          <div className="flex items-center gap-3">
                            <span
                              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                                u.role === "admin"
                                  ? "bg-brand-100 text-brand-700"
                                  : "bg-slate-100 text-slate-600"
                              }`}
                            >
                              {initials(u.fullName ?? u.email)}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate font-medium text-slate-900">
                                {u.fullName ?? "—"}
                                {isSelf && (
                                  <span className="ml-2 text-xs font-normal text-slate-400">(you)</span>
                                )}
                              </p>
                              <p className="truncate text-xs text-slate-500">{u.email}</p>
                            </div>
                          </div>
                        </td>
                        <td className={TABLE.td}>
                          <select
                            aria-label={`Role for ${u.email}`}
                            value={u.role}
                            disabled={busy || isSelf}
                            onChange={(e) =>
                              requestPatch(u, { role: e.target.value as AdminUserRecord["role"] })
                            }
                            className={`${SELECT_CLASS} py-1.5 text-xs`}
                          >
                            <option value="customer">Customer</option>
                            <option value="admin">Admin</option>
                          </select>
                        </td>
                        <td className={TABLE.td}>
                          <div className="flex items-center gap-2">
                            <span
                              aria-hidden
                              className={`h-2 w-2 rounded-full ${
                                u.accountStatus === "active"
                                  ? "bg-emerald-500"
                                  : u.accountStatus === "suspended"
                                    ? "bg-red-500"
                                    : "bg-amber-500"
                              }`}
                            />
                            <select
                              aria-label={`Account status for ${u.email}`}
                              value={u.accountStatus}
                              disabled={busy || isSelf}
                              onChange={(e) =>
                                requestPatch(u, {
                                  accountStatus: e.target.value as AdminUserRecord["accountStatus"],
                                })
                              }
                              className={`${SELECT_CLASS} py-1.5 text-xs`}
                            >
                              <option value="active">Active</option>
                              <option value="pending">Pending</option>
                              <option value="suspended">Suspended</option>
                            </select>
                            {busy && <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}
                          </div>
                        </td>
                        <td className={TABLE.td}>{formatDate(u.createdAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
              Showing {filtered.length} of {users.length} users
            </div>
          </>
        )}
      </Card>

      <ConfirmDialog
        open={pending !== null}
        title={pending?.title ?? ""}
        description={pending?.description ?? ""}
        confirmLabel="Confirm change"
        tone={pending?.tone ?? "warning"}
        busy={busyId !== null}
        onCancel={() => setPending(null)}
        onConfirm={() => {
          if (pending) void applyPatch(pending.user, pending.patch);
        }}
      />
    </>
  );
}

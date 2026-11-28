"use client";

import { useMemo, useState } from "react";
import { Package, Search } from "lucide-react";
import type { AdminProductRecord } from "@/lib/services/admin-console";
import { Card, EmptyState, INPUT_CLASS, SELECT_CLASS, TABLE } from "@/components/ui/Panel";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/ToastProvider";

type Draft = { setup: string; rate: string };

const NUMBER_INPUT =
  "w-28 rounded-lg border border-slate-300 bg-white py-1.5 pl-6 pr-2 text-right text-sm text-slate-900 tabular-nums shadow-xs outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15";

export function AdminProductsManager({ products: initialProducts }: { products: AdminProductRecord[] }) {
  const toast = useToast();
  const [products, setProducts] = useState(initialProducts);
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() =>
    Object.fromEntries(
      initialProducts.map((p) => [p.id, { setup: String(p.baseSetupFee), rate: String(p.ratePerSqCm) }]),
    ),
  );
  const [query, setQuery] = useState("");
  const [division, setDivision] = useState("ALL");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toggleTarget, setToggleTarget] = useState<AdminProductRecord | null>(null);

  const divisions = useMemo(
    () => Array.from(new Set(products.map((p) => p.divisionName))).sort(),
    [products],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products
      .filter((p) => (division === "ALL" ? true : p.divisionName === division))
      .filter((p) => !q || p.name.toLowerCase().includes(q) || p.slug.includes(q))
      .sort((a, b) => a.divisionName.localeCompare(b.divisionName) || a.name.localeCompare(b.name));
  }, [products, query, division]);

  function isDirty(p: AdminProductRecord) {
    const d = drafts[p.id];
    return Boolean(d) && (Number(d.setup) !== p.baseSetupFee || Number(d.rate) !== p.ratePerSqCm);
  }

  async function patchProduct(
    product: AdminProductRecord,
    body: { isActive?: boolean; baseSetupFee?: number; ratePerSqCm?: number },
  ) {
    setBusyId(product.id);
    try {
      const res = await fetch("/api/admin/products", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId: product.id, ...body }),
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        toast.error("Product update failed", data.error ?? "Could not update product.");
        return false;
      }
      setProducts((prev) => prev.map((p) => (p.id === product.id ? { ...p, ...body } : p)));
      return true;
    } catch {
      toast.error("Network error", "Could not update product.");
      return false;
    } finally {
      setBusyId(null);
    }
  }

  async function savePricing(product: AdminProductRecord) {
    const draft = drafts[product.id];
    const baseSetupFee = Number(draft?.setup);
    const ratePerSqCm = Number(draft?.rate);
    if (!Number.isFinite(baseSetupFee) || baseSetupFee < 0 || !Number.isFinite(ratePerSqCm) || ratePerSqCm <= 0) {
      toast.warning("Invalid pricing", "Setup fee must be 0 or more and the area rate must be above 0.");
      return;
    }
    if (await patchProduct(product, { baseSetupFee, ratePerSqCm })) {
      toast.success("Pricing saved", `${product.name} now uses the new rule.`);
    }
  }

  async function confirmToggle() {
    if (!toggleTarget) return;
    const next = !toggleTarget.isActive;
    if (await patchProduct(toggleTarget, { isActive: next })) {
      toast.success(
        next ? `${toggleTarget.name} enabled` : `${toggleTarget.name} disabled`,
        next ? "Product is now visible in the storefront." : "Product is hidden from new configurations.",
      );
      setToggleTarget(null);
    }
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
              placeholder="Search products"
              aria-label="Search products"
              className={`${INPUT_CLASS} pl-9`}
            />
          </div>
          <select
            aria-label="Filter by division"
            value={division}
            onChange={(e) => setDivision(e.target.value)}
            className={`${SELECT_CLASS} sm:w-52`}
          >
            <option value="ALL">All divisions</option>
            {divisions.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>

        {filtered.length === 0 ? (
          <EmptyState icon={Package} title="No products found" description="Try a different search or division." />
        ) : (
          <div className={TABLE.wrapper}>
            <table className={TABLE.table}>
              <thead className="bg-slate-50/60">
                <tr>
                  <th className={TABLE.th}>Product</th>
                  <th className={TABLE.th}>Templates</th>
                  <th className={TABLE.th}>Setup fee</th>
                  <th className={TABLE.th}>Rate per cm²</th>
                  <th className={TABLE.th}>Visibility</th>
                  <th className={TABLE.thRight}>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p) => {
                  const draft = drafts[p.id] ?? { setup: String(p.baseSetupFee), rate: String(p.ratePerSqCm) };
                  const dirty = isDirty(p);
                  const busy = busyId === p.id;
                  return (
                    <tr key={p.id} className={TABLE.row}>
                      <td className={TABLE.td}>
                        <span className="font-medium text-slate-900">{p.name}</span>
                        <span className="block text-xs text-slate-500">{p.divisionName}</span>
                      </td>
                      <td className={`${TABLE.td} tabular-nums`}>{p.templateCount}</td>
                      <td className={TABLE.td}>
                        <div className="relative inline-block">
                          <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                            £
                          </span>
                          <input
                            type="number"
                            step="0.5"
                            min="0"
                            aria-label={`Setup fee for ${p.name}`}
                            value={draft.setup}
                            onChange={(e) =>
                              setDrafts((prev) => ({ ...prev, [p.id]: { ...draft, setup: e.target.value } }))
                            }
                            className={NUMBER_INPUT}
                          />
                        </div>
                      </td>
                      <td className={TABLE.td}>
                        <div className="relative inline-block">
                          <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                            £
                          </span>
                          <input
                            type="number"
                            step="0.0005"
                            min="0.0001"
                            aria-label={`Rate per square centimetre for ${p.name}`}
                            value={draft.rate}
                            onChange={(e) =>
                              setDrafts((prev) => ({ ...prev, [p.id]: { ...draft, rate: e.target.value } }))
                            }
                            className={NUMBER_INPUT}
                          />
                        </div>
                      </td>
                      <td className={TABLE.td}>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={p.isActive}
                          aria-label={`${p.isActive ? "Disable" : "Enable"} ${p.name}`}
                          disabled={busy}
                          onClick={() => setToggleTarget(p)}
                          className="inline-flex items-center gap-2 text-sm disabled:opacity-50"
                        >
                          <span
                            className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors ${
                              p.isActive ? "bg-emerald-500" : "bg-slate-300"
                            }`}
                          >
                            <span
                              className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
                                p.isActive ? "translate-x-4" : "translate-x-0.5"
                              }`}
                            />
                          </span>
                          <span className={p.isActive ? "text-slate-900" : "text-slate-500"}>
                            {p.isActive ? "Live" : "Hidden"}
                          </span>
                        </button>
                      </td>
                      <td className={TABLE.tdRight}>
                        <div className="inline-flex items-center gap-1.5">
                          {dirty && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={busy}
                              onClick={() =>
                                setDrafts((prev) => ({
                                  ...prev,
                                  [p.id]: { setup: String(p.baseSetupFee), rate: String(p.ratePerSqCm) },
                                }))
                              }
                            >
                              Reset
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="dark"
                            size="sm"
                            disabled={!dirty}
                            loading={busy && dirty}
                            onClick={() => void savePricing(p)}
                          >
                            Save
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <ConfirmDialog
        open={toggleTarget !== null}
        title={
          toggleTarget ? `${toggleTarget.isActive ? "Disable" : "Enable"} ${toggleTarget.name}?` : ""
        }
        description={
          toggleTarget?.isActive
            ? "Customers will no longer see this product for new configurations. Existing orders are unaffected."
            : "Customers will be able to configure and order this product again."
        }
        confirmLabel={toggleTarget?.isActive ? "Disable product" : "Enable product"}
        tone={toggleTarget?.isActive ? "warning" : "success"}
        busy={busyId !== null}
        onCancel={() => setToggleTarget(null)}
        onConfirm={() => void confirmToggle()}
      />
    </>
  );
}

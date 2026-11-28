"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut, Loader2 } from "lucide-react";
import { useToast } from "@/components/ui/ToastProvider";

interface SignOutButtonProps {
  className?: string;
}

export function SignOutButton({ className }: SignOutButtonProps) {
  const router = useRouter();
  const toast = useToast();
  const [loading, setLoading] = useState(false);

  async function handleSignOut() {
    setLoading(true);
    try {
      const res = await fetch("/api/auth/logout", { method: "POST" });
      if (!res.ok) {
        toast.error("Sign out failed", "Please try again.");
        return;
      }
      toast.info("Signed out", "You have been logged out safely.");
      router.push("/login");
      router.refresh();
    } catch {
      toast.error("Network error", "Could not sign out right now.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleSignOut}
      disabled={loading}
      className={
        className ??
        "inline-flex items-center gap-2 rounded-md border border-gray-300 bg-white px-3.5 py-2 text-xs font-medium text-gray-700 shadow-xs transition-all duration-150 hover:bg-gray-50 active:scale-[0.99] disabled:opacity-50"
      }
    >
      {loading ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
      ) : (
        <LogOut className="h-3.5 w-3.5" />
      )}
      {loading ? "Signing out..." : "Sign out"}
    </button>
  );
}

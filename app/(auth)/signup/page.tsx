import { Suspense } from "react";
import Link from "next/link";
import { AuthForm } from "@/components/auth/AuthForm";

export default function SignupPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#F4F2ED] px-4 py-12">
      <Link
        href="/"
        className="mb-8 font-mono text-xs font-semibold uppercase tracking-[0.2em] text-zinc-700 hover:text-zinc-950"
      >
        ← Back to Digital Heroes Storefront
      </Link>
      <Suspense
        fallback={
          <div className="h-96 w-full max-w-md animate-pulse rounded-2xl border border-zinc-200 bg-white" />
        }
      >
        <AuthForm mode="signup" />
      </Suspense>
    </main>
  );
}

import { Suspense } from "react";
import Link from "next/link";
import { AuthForm } from "@/components/auth/AuthForm";

export default function SignupPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-gray-50 px-4 py-12">
      <Link
        href="/"
        className="mb-6 text-sm font-medium text-gray-600 hover:text-gray-900"
      >
        ← Back to Digital Heroes
      </Link>
      <Suspense
        fallback={
          <div className="h-96 w-full max-w-md animate-pulse rounded-lg border border-gray-200 bg-white" />
        }
      >
        <AuthForm mode="signup" />
      </Suspense>
    </main>
  );
}

import { AuthForm } from "@/components/auth/AuthForm";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { getCurrentSession } from "@/lib/auth/session";

export const metadata = { title: "Sign in · Digital Heroes" };

async function LoginFormWithSession() {
  const session = await getCurrentSession();
  const activeUserEmail = session ? session.email : null;
  const activeDashboardHref =
    session?.profile.role === "admin" ? "/admin" : "/dashboard";

  return (
    <AuthForm
      mode="login"
      activeUserEmail={activeUserEmail}
      activeDashboardHref={activeDashboardHref}
    />
  );
}

export default function LoginPage() {
  return (
    <AuthLayout>
      <LoginFormWithSession />
    </AuthLayout>
  );
}

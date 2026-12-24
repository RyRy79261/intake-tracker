import { AuthShell } from "@/app/(app)/auth/auth-shell";
import { ForgotPasswordForm } from "@/app/(app)/auth/forgot-password-form";

export default function ForgotPasswordPage() {
  return (
    <AuthShell>
      <ForgotPasswordForm />
    </AuthShell>
  );
}

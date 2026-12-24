import { AuthShell } from "@/app/(app)/auth/auth-shell";
import { SignUpForm } from "@/app/(app)/auth/sign-up-form";

export default function SignUpPage() {
  return (
    <AuthShell>
      <SignUpForm />
    </AuthShell>
  );
}

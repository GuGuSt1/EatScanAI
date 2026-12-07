import { AuthForm } from "@/components/auth/auth-form";
import { isGoogleAuthConfigured } from "@/lib/auth";

export default function LoginPage() {
  return <AuthForm googleEnabled={isGoogleAuthConfigured()} />;
}

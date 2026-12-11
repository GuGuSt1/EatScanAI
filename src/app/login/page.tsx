import { AuthForm } from "@/components/auth/auth-form";
import { isGoogleAuthConfigured } from "@/lib/auth";

export const dynamic = "force-dynamic";

interface LoginPageProps {
  searchParams: Promise<{ error?: string }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  return (
    <AuthForm
      googleEnabled={isGoogleAuthConfigured()}
      initialError={params.error}
    />
  );
}

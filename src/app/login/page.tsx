import { Suspense } from "react";
import { AuthForm } from "@/components/auth/auth-form";
import { isGoogleAuthConfigured } from "@/lib/auth";

interface LoginPageProps {
  searchParams: Promise<{ error?: string }>;
}

async function LoginContent({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  return (
    <AuthForm
      googleEnabled={isGoogleAuthConfigured()}
      initialError={params.error}
    />
  );
}

export default function LoginPage({ searchParams }: LoginPageProps) {
  return (
    <Suspense fallback={null}>
      <LoginContent searchParams={searchParams} />
    </Suspense>
  );
}

import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { getDb } from "@/db";
import * as schema from "@/db/schema";

type AuthInstance = ReturnType<typeof createAuth>;

function normalizeOrigin(raw?: string | null): string | null {
  const trimmed = raw?.trim().replace(/\/+$/, "");
  if (!trimmed) return null;
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

export function resolveBaseUrl(): string {
  const configured = normalizeOrigin(process.env.BETTER_AUTH_URL);
  const publicUrl = normalizeOrigin(process.env.NEXT_PUBLIC_APP_URL);
  const vercelProd = normalizeOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL);
  const vercelPreview = normalizeOrigin(process.env.VERCEL_URL);

  // En développement local, évite les erreurs `state_mismatch` / cookies sécurisés
  // si `.env.local` contient l'URL de production Vercel.
  if (process.env.NODE_ENV !== "production") {
    if (!configured || configured.includes("vercel.app")) {
      return "http://localhost:3000";
    }
    return configured;
  }

  return (
    configured ||
    vercelProd ||
    vercelPreview ||
    publicUrl ||
    "http://localhost:3000"
  );
}

export function resolveTrustedOrigins(): string[] {
  const candidates = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    normalizeOrigin(process.env.BETTER_AUTH_URL),
    normalizeOrigin(process.env.NEXT_PUBLIC_APP_URL),
    normalizeOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL),
    normalizeOrigin(process.env.VERCEL_URL),
  ];

  const origins: string[] = [];
  for (const item of candidates) {
    if (item && !origins.includes(item)) {
      origins.push(item);
    }
  }
  return origins;
}

export function isGoogleAuthConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() &&
      process.env.GOOGLE_CLIENT_SECRET?.trim(),
  );
}

function createAuth() {
  const googleConfigured = isGoogleAuthConfigured();

  const baseUrl = resolveBaseUrl();

  return betterAuth({
    baseURL: baseUrl,
    trustedOrigins: resolveTrustedOrigins(),
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
      },
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
    },
    rateLimit: {
      enabled: true,
      window: 60,
      max: 60,
      customRules: {
        "/sign-in/email": { window: 60, max: 10 },
        "/sign-up/email": { window: 60, max: 5 },
        "/sign-in/social": { window: 60, max: 15 },
      },
    },
    advanced: {
      useSecureCookies:
        process.env.VERCEL === "1" || baseUrl.startsWith("https://"),
    },
    ...(googleConfigured
      ? {
          socialProviders: {
            google: {
              clientId: process.env.GOOGLE_CLIENT_ID!.trim(),
              clientSecret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
              prompt: "select_account",
            },
          },
        }
      : {}),
    plugins: [nextCookies()],
  });
}

let cachedAuth: AuthInstance | null = null;

/**
 * Instance Better Auth initialisée à la demande (lazy) pour permettre
 * le build Next.js même avant la configuration de DATABASE_URL.
 */
export function getAuth(): AuthInstance {
  if (!cachedAuth) {
    cachedAuth = createAuth();
  }
  return cachedAuth;
}

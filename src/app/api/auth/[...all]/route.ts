import { toNextJsHandler } from "better-auth/next-js";
import { NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";
import { isDatabaseConfigured } from "@/lib/env";
import { guardApiRequest } from "@/lib/security";

function unconfiguredResponse() {
  return NextResponse.json(
    {
      error: "DATABASE_NOT_CONFIGURED",
      message:
        "Configure DATABASE_URL et BETTER_AUTH_SECRET dans .env.local pour activer l'authentification.",
    },
    { status: 503 },
  );
}

export async function GET(request: Request) {
  const guard = await guardApiRequest(request, {
    bucket: "auth:get",
    rateLimit: { max: 60, windowMs: 60_000 },
  });
  if (!guard.ok) return guard.response;

  if (!isDatabaseConfigured()) {
    return unconfiguredResponse();
  }
  const { GET: handler } = toNextJsHandler(getAuth());
  return handler(request);
}

export async function POST(request: Request) {
  const guard = await guardApiRequest(request, {
    bucket: "auth:post",
    rateLimit: { max: 20, windowMs: 60_000 },
    checkCsrf: true,
  });
  if (!guard.ok) return guard.response;

  if (!isDatabaseConfigured()) {
    return unconfiguredResponse();
  }
  const { POST: handler } = toNextJsHandler(getAuth());
  return handler(request);
}

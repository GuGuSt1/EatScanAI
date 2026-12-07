import { toNextJsHandler } from "better-auth/next-js";
import { NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";
import { isDatabaseConfigured } from "@/lib/env";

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
  if (!isDatabaseConfigured()) {
    return unconfiguredResponse();
  }
  const { GET: handler } = toNextJsHandler(getAuth());
  return handler(request);
}

export async function POST(request: Request) {
  if (!isDatabaseConfigured()) {
    return unconfiguredResponse();
  }
  const { POST: handler } = toNextJsHandler(getAuth());
  return handler(request);
}

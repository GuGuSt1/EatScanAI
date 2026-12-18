import { createHash, timingSafeEqual } from "node:crypto";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { getAuth, resolveTrustedOrigins } from "@/lib/auth";
import { isDatabaseConfigured } from "@/lib/env";

const SCANNER_UA_REGEX =
  /\b(sqlmap|nikto|nessus|acunetix|masscan|zgrab|nuclei|gobuster|dirbuster|wfuzz|hydra|nmap|wpscan|ffuf|havij|openvas|netsparker|burpsuite|dirb|jaeles)\b/i;

const SUSPICIOUS_PATH_REGEX =
  /(\.\.|%2e%2e|\/\.env|\/\.git|\/wp-admin|\/wp-login|\/phpmyadmin|\/xmlrpc\.php|\/etc\/passwd|\/proc\/self|\/actuator\/env|\/\.aws\/credentials)/i;

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

const MAX_STORE_KEYS = 10_000;

interface RateLimitBucket {
  timestamps: number[];
  expiresAt: number;
}

const rateLimitStore = new Map<string, RateLimitBucket>();

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
  retryAfterSec: number;
}

export function resetRateLimitStore(): void {
  rateLimitStore.clear();
}

export function getClientIp(request: Request): string {
  const candidates = [
    request.headers.get("x-vercel-forwarded-for"),
    request.headers.get("x-forwarded-for"),
    request.headers.get("x-real-ip"),
  ];

  for (const raw of candidates) {
    if (!raw) continue;
    const first = raw.split(",")[0]?.trim();
    if (first && first.length <= 64 && /^[0-9a-fA-F.:]+$/.test(first)) {
      return first;
    }
  }

  return "unknown";
}

export function isSuspiciousBotOrScanner(request: Request): {
  blocked: boolean;
  reason?: string;
} {
  const ua = request.headers.get("user-agent") ?? "";
  if (SCANNER_UA_REGEX.test(ua)) {
    return {
      blocked: true,
      reason: "User-Agent identifié comme outil de scan non autorisé.",
    };
  }

  let pathname = "";
  let search = "";
  try {
    const parsed = new URL(request.url);
    pathname = parsed.pathname;
    search = parsed.search;
  } catch {
    pathname = request.url;
  }

  let decoded = `${pathname}${search}`;
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // Garde la chaîne brute si mal encodée
  }

  if (
    SUSPICIOUS_PATH_REGEX.test(pathname) ||
    SUSPICIOUS_PATH_REGEX.test(decoded)
  ) {
    return {
      blocked: true,
      reason: "Chemin ou séquence d'exploration suspecte bloquée.",
    };
  }

  return { blocked: false };
}

function parseOrigin(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function collectAllowedOrigins(request: Request): Set<string> {
  const allowed = new Set<string>(resolveTrustedOrigins());

  try {
    allowed.add(new URL(request.url).origin);
  } catch {
    // Ignore si URL relative
  }

  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || request.headers.get("host")?.split(",")[0]?.trim();
  if (host) {
    const protoHeader = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
    const proto =
      protoHeader === "http" || protoHeader === "https"
        ? protoHeader
        : host.startsWith("localhost") || host.startsWith("127.0.0.1")
          ? "http"
          : "https";
    allowed.add(`${proto}://${host}`);
  }

  return allowed;
}

export function verifySameOrigin(
  request: Request,
  options?: { requireOriginInProd?: boolean },
): { ok: boolean; reason?: string } {
  const method = request.method.toUpperCase();
  if (!MUTATING_METHODS.has(method)) {
    return { ok: true };
  }

  const secFetchSite = request.headers
    .get("sec-fetch-site")
    ?.trim()
    .toLowerCase();
  if (secFetchSite === "cross-site") {
    return { ok: false, reason: "Requête cross-site bloquée (CSRF)." };
  }

  const allowedOrigins = collectAllowedOrigins(request);
  const originHeader = request.headers.get("origin");
  const refererHeader = request.headers.get("referer");

  if (originHeader) {
    const parsedOrigin = parseOrigin(originHeader);
    if (!parsedOrigin || !allowedOrigins.has(parsedOrigin)) {
      return { ok: false, reason: "En-tête Origin non autorisé." };
    }
    return { ok: true };
  }

  if (refererHeader) {
    const parsedReferer = parseOrigin(refererHeader);
    if (!parsedReferer || !allowedOrigins.has(parsedReferer)) {
      return { ok: false, reason: "En-tête Referer non autorisé." };
    }
    return { ok: true };
  }

  if (
    process.env.NODE_ENV === "production" &&
    options?.requireOriginInProd &&
    secFetchSite !== "same-origin"
  ) {
    return {
      ok: false,
      reason: "En-tête Origin requis pour cette action.",
    };
  }

  return { ok: true };
}

function pruneRateLimitStore(now: number): void {
  for (const [key, bucket] of rateLimitStore.entries()) {
    if (bucket.expiresAt <= now || bucket.timestamps.length === 0) {
      rateLimitStore.delete(key);
    }
  }

  while (rateLimitStore.size >= MAX_STORE_KEYS) {
    const oldestKey = rateLimitStore.keys().next().value;
    if (!oldestKey) break;
    rateLimitStore.delete(oldestKey);
  }
}

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
): RateLimitResult {
  const now = Date.now();
  const windowStart = now - windowMs;
  const existing = rateLimitStore.get(key);

  const recent = existing
    ? existing.timestamps.filter((ts) => ts > windowStart)
    : [];

  if (recent.length >= limit) {
    const oldestInWindow = recent[0] ?? now;
    const resetAt = oldestInWindow + windowMs;
    const retryAfterSec = Math.max(1, Math.ceil((resetAt - now) / 1000));
    rateLimitStore.set(key, { timestamps: recent, expiresAt: resetAt });
    return {
      allowed: false,
      remaining: 0,
      resetAt,
      retryAfterSec,
    };
  }

  recent.push(now);
  if (!existing && rateLimitStore.size >= MAX_STORE_KEYS) {
    pruneRateLimitStore(now);
  }
  const resetAt = (recent[0] ?? now) + windowMs;
  rateLimitStore.set(key, { timestamps: recent, expiresAt: resetAt });

  return {
    allowed: true,
    remaining: Math.max(0, limit - recent.length),
    resetAt,
    retryAfterSec: 0,
  };
}

export async function readJsonBodyWithLimit<T = unknown>(
  request: Request,
  maxBytes: number,
): Promise<{ ok: true; data: T } | { ok: false; response: NextResponse }> {
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const declaredBytes = Number.parseInt(contentLengthHeader, 10);
    if (Number.isFinite(declaredBytes) && declaredBytes > maxBytes) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "Requête trop volumineuse." },
          { status: 413 },
        ),
      };
    }
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Impossible de lire le corps de la requête." },
        { status: 400 },
      ),
    };
  }

  if (Buffer.byteLength(rawText, "utf8") > maxBytes) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Requête trop volumineuse." },
        { status: 413 },
      ),
    };
  }

  try {
    return { ok: true, data: JSON.parse(rawText) as T };
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Payload JSON invalide." },
        { status: 400 },
      ),
    };
  }
}

export function safeCompareSecret(
  provided: string | null | undefined,
  expected: string,
): boolean {
  if (!provided || !expected) return false;
  const providedHash = createHash("sha256").update(provided).digest();
  const expectedHash = createHash("sha256").update(expected).digest();
  return timingSafeEqual(providedHash, expectedHash);
}

function isPrivateOrLocalHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    !lower ||
    lower === "localhost" ||
    lower === "0.0.0.0" ||
    lower === "::1" ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal") ||
    lower.endsWith(".localhost")
  ) {
    return true;
  }

  const ipv4Match = lower.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    ) {
      return true;
    }
  }

  if (
    lower.startsWith("fc") ||
    lower.startsWith("fd") ||
    lower.startsWith("fe80") ||
    lower.startsWith("::ffff:")
  ) {
    return true;
  }

  return false;
}

export function isSafeImageUrl(url: string): boolean {
  if (typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 2048) {
    return false;
  }
  for (let i = 0; i < trimmed.length; i += 1) {
    const code = trimmed.charCodeAt(i);
    if (code < 32 || code === 92) {
      return false;
    }
  }

  if (trimmed.startsWith("/")) {
    return !trimmed.startsWith("//") && !trimmed.includes("..");
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    if (isPrivateOrLocalHostname(parsed.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

export interface AuthenticatedUserSummary {
  id: string;
  name?: string | null;
  email?: string | null;
}

export async function getAuthenticatedUser(): Promise<AuthenticatedUserSummary | null> {
  if (!isDatabaseConfigured()) return null;
  try {
    const session = await getAuth().api.getSession({
      headers: await headers(),
    });
    if (!session?.user?.id) return null;
    return {
      id: session.user.id,
      name: session.user.name ?? null,
      email: session.user.email ?? null,
    };
  } catch {
    return null;
  }
}

export interface GuardApiOptions {
  bucket: string;
  rateLimit: {
    max: number;
    windowMs: number;
  };
  requireAuth?: boolean;
  checkCsrf?: boolean;
  requireOriginInProd?: boolean;
}

export async function guardApiRequest(
  request: Request,
  options: GuardApiOptions,
): Promise<
  | {
      ok: true;
      userId: string | null;
      user: AuthenticatedUserSummary | null;
      ip: string;
    }
  | { ok: false; response: NextResponse }
> {
  const scannerCheck = isSuspiciousBotOrScanner(request);
  if (scannerCheck.blocked) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: scannerCheck.reason ?? "Requête refusée." },
        { status: 403 },
      ),
    };
  }

  if (options.checkCsrf) {
    const csrfCheck = verifySameOrigin(request, {
      requireOriginInProd: options.requireOriginInProd,
    });
    if (!csrfCheck.ok) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: csrfCheck.reason ?? "Origine non autorisée." },
          { status: 403 },
        ),
      };
    }
  }

  let user: AuthenticatedUserSummary | null = null;
  if (options.requireAuth && isDatabaseConfigured()) {
    user = await getAuthenticatedUser();
    if (!user) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "Authentification requise." },
          { status: 401 },
        ),
      };
    }
  }

  const ip = getClientIp(request);
  const ipKey = `${options.bucket}:ip:${ip}`;
  const ipLimit = checkRateLimit(
    ipKey,
    options.rateLimit.max,
    options.rateLimit.windowMs,
  );
  if (!ipLimit.allowed) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: "Trop de requêtes. Patiente quelques instants avant de réessayer.",
        },
        {
          status: 429,
          headers: {
            "Retry-After": String(ipLimit.retryAfterSec),
            "X-RateLimit-Remaining": "0",
          },
        },
      ),
    };
  }

  if (user?.id) {
    const userKey = `${options.bucket}:user:${user.id}`;
    const userLimit = checkRateLimit(
      userKey,
      options.rateLimit.max,
      options.rateLimit.windowMs,
    );
    if (!userLimit.allowed) {
      return {
        ok: false,
        response: NextResponse.json(
          {
            error:
              "Trop de requêtes sur ce compte. Patiente quelques instants avant de réessayer.",
          },
          {
            status: 429,
            headers: {
              "Retry-After": String(userLimit.retryAfterSec),
              "X-RateLimit-Remaining": "0",
            },
          },
        ),
      };
    }
  }

  return {
    ok: true,
    userId: user?.id ?? null,
    user,
    ip,
  };
}

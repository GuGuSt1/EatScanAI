import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it } from "vitest";
import nextConfig from "../next.config";
import { GET as getRecipePhotoById } from "../src/app/api/recipes/photo/[id]/route";
import { proxy } from "../src/proxy";
import {
  checkRateLimit,
  guardApiRequest,
  isSafeImageUrl,
  isSuspiciousBotOrScanner,
  readJsonBodyWithLimit,
  resetRateLimitStore,
  safeCompareSecret,
  verifySameOrigin,
} from "../src/lib/security";

describe("Sécurité, Anti-Bot & Pentesting — EatScanAI", () => {
  beforeEach(() => {
    resetRateLimitStore();
  });

  it("bloque les bots/scanners offensifs et sondes tout en laissant passer les navigateurs légitimes", () => {
    const blockedRequests = [
      new Request("https://eat-scan-ai.vercel.app/api/foods/search?q=poulet", {
        headers: { "user-agent": "sqlmap/1.7.11#stable" },
      }),
      new Request("https://eat-scan-ai.vercel.app/api/foods/search", {
        headers: { "user-agent": "Mozilla/5.0 Nikto/2.5.0" },
      }),
      new Request("https://eat-scan-ai.vercel.app/api/foods/search", {
        headers: { "user-agent": "nuclei - Open-source project" },
      }),
      new Request("https://eat-scan-ai.vercel.app/.env", {
        headers: { "user-agent": "Mozilla/5.0" },
      }),
      new Request("https://eat-scan-ai.vercel.app/api/recipes/..%2f..%2fetc/passwd", {
        headers: { "user-agent": "Mozilla/5.0" },
      }),
      new Request("https://eat-scan-ai.vercel.app/wp-admin/install.php", {
        headers: { "user-agent": "Mozilla/5.0" },
      }),
    ];

    for (const req of blockedRequests) {
      expect(isSuspiciousBotOrScanner(req).blocked).toBe(true);
    }

    const legitimate = [
      new Request("https://eat-scan-ai.vercel.app/api/foods/search?q=poulet", {
        headers: {
          "user-agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
        },
      }),
      new Request("https://eat-scan-ai.vercel.app/api/recipes/community", {
        headers: {
          "user-agent":
            "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1",
        },
      }),
    ];

    for (const req of legitimate) {
      expect(isSuspiciousBotOrScanner(req).blocked).toBe(false);
    }
  });

  it("applique le proxy Next.js 16 (bloque TRACE/TRACK, scanners et sondes sensibles)", () => {
    const traceRes = proxy({
      method: "TRACE",
      headers: new Headers(),
      nextUrl: new URL("https://eat-scan-ai.vercel.app/"),
    } as unknown as NextRequest);
    expect(traceRes.status).toBe(405);

    const trackRes = proxy({
      method: "TRACK",
      headers: new Headers(),
      nextUrl: new URL("https://eat-scan-ai.vercel.app/"),
    } as unknown as NextRequest);
    expect(trackRes.status).toBe(405);

    const envProbeRes = proxy(
      new NextRequest("https://eat-scan-ai.vercel.app/.env", {
        headers: { "user-agent": "Mozilla/5.0" },
      }),
    );
    expect(envProbeRes.status).toBe(403);

    const scannerRes = proxy(
      new NextRequest("https://eat-scan-ai.vercel.app/recipes", {
        headers: { "user-agent": "masscan/1.3" },
      }),
    );
    expect(scannerRes.status).toBe(403);

    const normalRes = proxy(
      new NextRequest("https://eat-scan-ai.vercel.app/recipes", {
        headers: {
          "user-agent":
            "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15",
        },
      }),
    );
    expect(normalRes.status).toBe(200);
  });

  it("applique le rate-limiting glissant (HTTP 429 + Retry-After) et borne la mémoire", async () => {
    const first = checkRateLimit("test:ip:1.2.3.4", 2, 60_000);
    const second = checkRateLimit("test:ip:1.2.3.4", 2, 60_000);
    const third = checkRateLimit("test:ip:1.2.3.4", 2, 60_000);

    expect(first.allowed).toBe(true);
    expect(first.remaining).toBe(1);
    expect(second.allowed).toBe(true);
    expect(second.remaining).toBe(0);
    expect(third.allowed).toBe(false);
    expect(third.retryAfterSec).toBeGreaterThanOrEqual(1);

    const req = () =>
      new Request("https://eat-scan-ai.vercel.app/api/foods/search?q=riz", {
        headers: {
          "user-agent": "Mozilla/5.0 Chrome/131.0",
          "x-forwarded-for": "198.51.100.42",
        },
      });

    const g1 = await guardApiRequest(req(), {
      bucket: "test:guard",
      rateLimit: { max: 1, windowMs: 60_000 },
    });
    const g2 = await guardApiRequest(req(), {
      bucket: "test:guard",
      rateLimit: { max: 1, windowMs: 60_000 },
    });

    expect(g1.ok).toBe(true);
    expect(g2.ok).toBe(false);
    if (!g2.ok) {
      expect(g2.response.status).toBe(429);
      expect(g2.response.headers.get("Retry-After")).toBeTruthy();
      expect(g2.response.headers.get("X-RateLimit-Remaining")).toBe("0");
    }
  });

  it("bloque les requêtes CSRF cross-site et origines étrangères", async () => {
    const crossSite = new Request("https://eat-scan-ai.vercel.app/api/sync", {
      method: "PUT",
      headers: {
        "sec-fetch-site": "cross-site",
        origin: "https://evil.example",
      },
    });
    expect(verifySameOrigin(crossSite).ok).toBe(false);

    const evilReferer = new Request("https://eat-scan-ai.vercel.app/api/sync", {
      method: "POST",
      headers: {
        referer: "https://phishing.attacker.test/steal",
      },
    });
    expect(verifySameOrigin(evilReferer).ok).toBe(false);

    const legitimate = new Request("https://eat-scan-ai.vercel.app/api/sync", {
      method: "PUT",
      headers: {
        origin: "https://eat-scan-ai.vercel.app",
        "sec-fetch-site": "same-origin",
        "user-agent": "Mozilla/5.0 Chrome/131.0",
      },
    });
    expect(verifySameOrigin(legitimate, { requireOriginInProd: true }).ok).toBe(
      true,
    );

    const guardBlocked = await guardApiRequest(crossSite, {
      bucket: "test:csrf",
      rateLimit: { max: 10, windowMs: 60_000 },
      checkCsrf: true,
    });
    expect(guardBlocked.ok).toBe(false);
    if (!guardBlocked.ok) {
      expect(guardBlocked.response.status).toBe(403);
    }
  });

  it("rejette les payloads JSON surdimensionnés (DoS HTTP 413) et JSON invalide (HTTP 400)", async () => {
    const tooLargeHeader = new Request("https://eat-scan-ai.vercel.app/api/sync", {
      method: "PUT",
      headers: { "content-length": "50000" },
      body: "{}",
    });
    const r1 = await readJsonBodyWithLimit(tooLargeHeader, 1024);
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(r1.response.status).toBe(413);

    const tooLargeStream = new Request("https://eat-scan-ai.vercel.app/api/sync", {
      method: "PUT",
      body: JSON.stringify({ data: "a".repeat(2048) }),
    });
    const r2 = await readJsonBodyWithLimit(tooLargeStream, 512);
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.response.status).toBe(413);

    const badJson = new Request("https://eat-scan-ai.vercel.app/api/sync", {
      method: "PUT",
      body: "{not-valid-json",
    });
    const r3 = await readJsonBodyWithLimit(badJson, 512);
    expect(r3.ok).toBe(false);
    if (!r3.ok) expect(r3.response.status).toBe(400);
  });

  it("compare les secrets en temps constant (safeCompareSecret)", () => {
    expect(safeCompareSecret("super-secret-token", "super-secret-token")).toBe(
      true,
    );
    expect(safeCompareSecret("super-secret-token", "super-secret-wrong")).toBe(
      false,
    );
    expect(safeCompareSecret("short", "much-longer-secret")).toBe(false);
    expect(safeCompareSecret("", "expected")).toBe(false);
    expect(safeCompareSecret(null, "expected")).toBe(false);
  });

  it("valide strictement les URLs d'images contre XSS et SSRF (isSafeImageUrl)", () => {
    expect(isSafeImageUrl("/meals/recipes/cat-porridge-skyr-banane.webp")).toBe(
      true,
    );
    expect(
      isSafeImageUrl("https://images.openfoodfacts.org/images/products/123.jpg"),
    ).toBe(true);

    const maliciousOrSsrf = [
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "http://images.openfoodfacts.org/insecure.jpg",
      "//evil.example/payload.png",
      "/meals/../etc/passwd",
      "https://localhost/admin.png",
      "https://127.0.0.1/internal.png",
      "https://169.254.169.254/latest/meta-data/",
      "https://192.168.1.1/router.png",
      "https://10.0.0.5/internal.png",
      "https://172.16.0.1/internal.png",
      "https://service.internal/secret.png",
      "https://user:pass@example.com/img.png",
    ];

    for (const url of maliciousOrSsrf) {
      expect(isSafeImageUrl(url)).toBe(false);
    }
  });

  it("protège les photos personnelles (user-*) contre les accès IDOR non authentifiés", async () => {
    const req = new Request(
      "https://eat-scan-ai.vercel.app/api/recipes/photo/user-victime123-recette1",
      {
        headers: { "user-agent": "Mozilla/5.0 Chrome/131.0" },
      },
    );
    const res = await getRecipePhotoById(req, {
      params: Promise.resolve({ id: "user-victime123-recette1" }),
    });
    expect([401, 403]).toContain(res.status);
  });

  it("expose les en-têtes HTTP de sécurité, CSP strict et poweredByHeader désactivé dans next.config.ts", async () => {
    expect(nextConfig.poweredByHeader).toBe(false);
    const headerRules = await nextConfig.headers?.();
    expect(headerRules && headerRules.length).toBeGreaterThan(0);

    const rootHeaders = headerRules?.[0]?.headers ?? [];
    const byKey = new Map(rootHeaders.map((h) => [h.key, h.value]));

    expect(byKey.get("X-Content-Type-Options")).toBe("nosniff");
    expect(byKey.get("X-Frame-Options")).toBe("DENY");
    expect(byKey.get("Strict-Transport-Security")).toContain("max-age=63072000");
    expect(byKey.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(byKey.get("Permissions-Policy")).toContain("camera=(self)");
    expect(byKey.get("Permissions-Policy")).toContain("microphone=(self)");
    expect(byKey.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
    expect(byKey.get("Content-Security-Policy")).toContain("object-src 'none'");
  });
});

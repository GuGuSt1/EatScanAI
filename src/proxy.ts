import { NextResponse, type NextRequest } from "next/server";

const SCANNER_UA_REGEX =
  /\b(sqlmap|nikto|nessus|acunetix|masscan|zgrab|nuclei|gobuster|dirbuster|wfuzz|hydra|nmap|wpscan|ffuf|havij|openvas|netsparker|burpsuite|dirb|jaeles)\b/i;

const SUSPICIOUS_PATH_REGEX =
  /(\.\.|%2e%2e|\/\.env|\/\.git|\/wp-admin|\/wp-login|\/phpmyadmin|\/xmlrpc\.php|\/etc\/passwd|\/proc\/self|\/actuator\/env|\/\.aws\/credentials)/i;

export function proxy(request: NextRequest) {
  const method = request.method.toUpperCase();
  if (method === "TRACE" || method === "TRACK") {
    return new NextResponse("Method Not Allowed", { status: 405 });
  }

  const ua = request.headers.get("user-agent") ?? "";
  if (SCANNER_UA_REGEX.test(ua)) {
    return NextResponse.json(
      { error: "Requête automatisée non autorisée." },
      { status: 403 },
    );
  }

  const pathname = request.nextUrl.pathname;
  let decodedPath = pathname;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    // Garde le chemin brut si mal encodé
  }

  if (
    SUSPICIOUS_PATH_REGEX.test(pathname) ||
    SUSPICIOUS_PATH_REGEX.test(decodedPath)
  ) {
    return NextResponse.json(
      { error: "Chemin non autorisé." },
      { status: 403 },
    );
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.svg|icons/|meals/).*)",
  ],
};

import { NextResponse } from "next/server";
import { guardApiRequest } from "@/lib/security";
import { fetchOpenFoodFactsByBarcode } from "@/modules/foods";

export async function GET(
  request: Request,
  context: { params: Promise<{ code: string }> },
) {
  const guard = await guardApiRequest(request, {
    bucket: "foods:barcode",
    rateLimit: { max: 90, windowMs: 60_000 },
  });
  if (!guard.ok) return guard.response;

  const { code } = await context.params;
  const cleanCode = code.replace(/\D/g, "");

  if (cleanCode.length < 6 || cleanCode.length > 18) {
    return NextResponse.json(
      { error: "Code-barres invalide." },
      { status: 400 },
    );
  }

  try {
    const product = await fetchOpenFoodFactsByBarcode(cleanCode);
    if (!product) {
      return NextResponse.json(
        { error: "Produit introuvable sur Open Food Facts." },
        { status: 404 },
      );
    }
    return NextResponse.json({ product });
  } catch {
    return NextResponse.json(
      { error: "Impossible de contacter Open Food Facts pour le moment." },
      { status: 502 },
    );
  }
}

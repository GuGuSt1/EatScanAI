import { NextResponse } from "next/server";
import { fetchOpenFoodFactsByBarcode } from "@/modules/foods";

export async function GET(
  _request: Request,
  context: { params: Promise<{ code: string }> },
) {
  const { code } = await context.params;
  const cleanCode = code.replace(/\D/g, "");

  if (cleanCode.length < 6) {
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

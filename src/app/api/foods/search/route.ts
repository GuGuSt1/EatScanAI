import { NextResponse } from "next/server";
import { guardApiRequest } from "@/lib/security";
import {
  searchCiqualCatalog,
  searchFastFoodCatalog,
  searchOpenFoodFacts,
  searchSupermarketCatalog,
  type FoodSearchResponse,
} from "@/modules/foods";

export async function GET(request: Request) {
  const guard = await guardApiRequest(request, {
    bucket: "foods:search",
    rateLimit: { max: 90, windowMs: 60_000 },
  });
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(request.url);
  const query = (searchParams.get("q") ?? "").trim().slice(0, 120);
  const sourceFilter = searchParams.get("source") ?? "all"; // all | ciqual | fastfood | openfoodfacts
  const limitParam = Number.parseInt(searchParams.get("limit") ?? "20", 10);
  const limit = Number.isFinite(limitParam)
    ? Math.max(1, Math.min(40, limitParam))
    : 20;

  const includeCiqual = sourceFilter === "all" || sourceFilter === "ciqual";
  const includeFastfood = sourceFilter === "all" || sourceFilter === "fastfood";
  const includeSupermarket =
    sourceFilter === "all" || sourceFilter === "openfoodfacts";
  const includeOff =
    (sourceFilter === "all" || sourceFilter === "openfoodfacts") &&
    query.length >= 2;

  const ciqualResults = includeCiqual ? searchCiqualCatalog(query, limit) : [];
  const fastfoodResults = includeFastfood
    ? searchFastFoodCatalog(query, limit)
    : [];
  const supermarketResults = includeSupermarket
    ? searchSupermarketCatalog(query, limit)
    : [];

  let offResults: FoodSearchResponse["results"] = [];
  let offStatus: "ok" | "skipped" | "error" = includeOff ? "ok" : "skipped";

  if (includeOff) {
    try {
      offResults = await searchOpenFoodFacts(query, limit);
    } catch {
      offStatus = "error";
    }
  }

  // Lorsque l'utilisateur ne filtre pas et ne tape rien, on mélange Ciqual + Supermarché + Fast-Food
  const combined =
    query.length === 0 && sourceFilter === "all"
      ? [
          ...ciqualResults.slice(0, 8),
          ...supermarketResults.slice(0, 6),
          ...fastfoodResults.slice(0, 6),
        ]
      : [
          ...fastfoodResults,
          ...supermarketResults,
          ...ciqualResults,
          ...offResults,
        ].slice(0, limit * 2);

  const payload: FoodSearchResponse = {
    query,
    results: combined,
    sources: {
      ciqualCount: ciqualResults.length,
      fastfoodCount: fastfoodResults.length,
      supermarketCount: supermarketResults.length,
      openFoodFactsCount: supermarketResults.length + offResults.length,
      openFoodFactsStatus: offStatus,
    },
  };

  return NextResponse.json(payload);
}

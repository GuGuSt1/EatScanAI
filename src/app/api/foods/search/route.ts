import { NextResponse } from "next/server";
import {
  searchCiqualCatalog,
  searchFastFoodCatalog,
  searchOpenFoodFacts,
  type FoodSearchResponse,
} from "@/modules/foods";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const query = (searchParams.get("q") ?? "").trim();
  const sourceFilter = searchParams.get("source") ?? "all"; // all | ciqual | fastfood | openfoodfacts
  const limitParam = Number.parseInt(searchParams.get("limit") ?? "20", 10);
  const limit = Number.isFinite(limitParam)
    ? Math.max(1, Math.min(40, limitParam))
    : 20;

  const includeCiqual = sourceFilter === "all" || sourceFilter === "ciqual";
  const includeFastfood = sourceFilter === "all" || sourceFilter === "fastfood";
  const includeOff =
    (sourceFilter === "all" || sourceFilter === "openfoodfacts") &&
    query.length >= 2;

  const ciqualResults = includeCiqual ? searchCiqualCatalog(query, limit) : [];
  const fastfoodResults = includeFastfood
    ? searchFastFoodCatalog(query, limit)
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

  // Lorsque l'utilisateur ne filtre pas et ne tape rien, on mélange Ciqual + quelques classiques Fast-Food
  const combined =
    query.length === 0 && sourceFilter === "all"
      ? [...ciqualResults.slice(0, 12), ...fastfoodResults.slice(0, 8)]
      : [...fastfoodResults, ...ciqualResults, ...offResults].slice(0, limit * 2);

  const payload: FoodSearchResponse = {
    query,
    results: combined,
    sources: {
      ciqualCount: ciqualResults.length,
      fastfoodCount: fastfoodResults.length,
      openFoodFactsCount: offResults.length,
      openFoodFactsStatus: offStatus,
    },
  };

  return NextResponse.json(payload);
}

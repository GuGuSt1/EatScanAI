import type { FoodItem } from "./types";

export interface PortionPreset {
  label: string;
  grams: number;
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function dedupePresets(presets: PortionPreset[]): PortionPreset[] {
  const seen = new Set<string>();
  const out: PortionPreset[] = [];
  for (const p of presets) {
    const key = `${p.label}:${p.grams}`;
    if (!seen.has(key) && p.grams > 0) {
      seen.add(key);
      out.push(p);
    }
  }
  return out;
}

/**
 * Retourne des raccourcis de portions adaptés au type exact de produit :
 * - Huiles / sauces / miel / pâtes à tartiner / poudres : cuillère à café, cuillère à soupe
 * - Boissons / liquides : verre (250 ml), canette (330 ml), 500 ml, 1 L
 * - Alcools forts : 1 shot (40 ml), 1 verre (100 ml), 250 ml, 1 L
 * - Yaourts / skyr : 1 pot, 1 bol
 * - Œufs / tranches / fruits / oléagineux : unités, tranches, poignée
 * - Aliments solides classiques : portion par défaut, 100g, 150g, 200g
 */
export function getSmartPortionPresets(food: FoodItem): PortionPreset[] {
  const text = normalize(
    `${food.name} ${food.brand ?? ""} ${food.category ?? ""}`,
  );
  const unit = food.baseUnit;
  const def = Math.max(1, Math.round(food.defaultServingGrams));

  // 1. Huiles, vinaigres, sauces, condiments, pâtes à tartiner, miel, confiture, beurre, sucre
  if (
    /\b(huile|vinaigre|mayonnaise|ketchup|moutarde|sauce|pesto|sirop|miel|confiture|nutella|pate a tartiner|beurre|margarine|sucre|creme fraiche|beurre de cacahuete|puree d'amande|puree de noisette|tahini)\b/.test(
      text,
    )
  ) {
    const isHeavy = /\b(miel|confiture|nutella|pate a tartiner|beurre de cacahuete|puree d'amande|sirop)\b/.test(
      text,
    );
    const tsp = isHeavy ? 8 : 5;
    const tbsp = isHeavy ? 20 : 15;
    return dedupePresets([
      { label: `1 c. à café (${tsp}${unit})`, grams: tsp },
      { label: `1 c. à soupe (${tbsp}${unit})`, grams: tbsp },
      { label: `2 c. à soupe (${tbsp * 2}${unit})`, grams: tbsp * 2 },
      { label: `100 ${unit}`, grams: 100 },
    ]);
  }

  // 2. Poudres (whey, protéine, cacao, farine, maïzena, graines de chia, levure)
  if (
    /\b(whey|proteine en poudre|caseine|cacao|farine|maizena|chia|lin|psyllium|matcha|cafe soluble|sucre glace)\b/.test(
      text,
    )
  ) {
    return dedupePresets([
      { label: "1 c. à café (5g)", grams: 5 },
      { label: "1 c. à soupe (15g)", grams: 15 },
      { label: "1 dose (30g)", grams: 30 },
      { label: "100 g", grams: 100 },
    ]);
  }

  // 3. Spiritueux / alcools forts
  if (
    /\b(vodka|poliakov|whisky|whiskey|rhum|gin|tequila|cognac|pastis|ricard|liqueur|spiritueux)\b/.test(
      text,
    )
  ) {
    return dedupePresets([
      { label: "1 shot (40 ml)", grams: 40 },
      { label: "1 verre (100 ml)", grams: 100 },
      { label: "250 ml", grams: 250 },
      { label: "1 L", grams: 1000 },
    ]);
  }

  // 4. Boissons & liquides (eau, lait, jus, soda, café, thé, bière, vin, boisson végétale)
  if (
    unit === "ml" ||
    /\b(eau|lait|jus|soda|coca|pepsi|orangina|ice tea|the |cafe |boisson|smoothie|kefir|biere|vin |cidre|limonade|red bull|monster|oasis|fanta|sprite|schweppes)\b/.test(
      text,
    )
  ) {
    return dedupePresets([
      { label: "1 tasse (150 ml)", grams: 150 },
      { label: "1 verre (250 ml)", grams: 250 },
      { label: "1 canette (330 ml)", grams: 330 },
      { label: "500 ml", grams: 500 },
      { label: "1 L", grams: 1000 },
    ]);
  }

  // 5. Œufs
  if (/\b(oeuf|oeufs)\b/.test(text)) {
    return dedupePresets([
      { label: "1 œuf (60g)", grams: 60 },
      { label: "2 œufs (120g)", grams: 120 },
      { label: "3 œufs (180g)", grams: 180 },
      { label: "100 g", grams: 100 },
    ]);
  }

  // 6. Yaourts, skyr, fromage blanc, petit-suisse, compote
  if (/\b(yaourt|skyr|fromage blanc|petit-suisse|compote|faisselle|kefir)\b/.test(text)) {
    return dedupePresets([
      { label: "1 c. à soupe (20g)", grams: 20 },
      { label: "1 pot (125g)", grams: 125 },
      { label: "1 bol (200g)", grams: 200 },
      { label: "250 g", grams: 250 },
    ]);
  }

  // 7. Oléagineux, graines, flocons d'avoine, muesli, granola
  if (
    /\b(amande|noix|noisette|cacahuete|pistache|cajou|graine|avoine|muesli|granola|corn flakes|cereales)\b/.test(
      text,
    )
  ) {
    return dedupePresets([
      { label: "1 c. à soupe (15g)", grams: 15 },
      { label: "1 poignée (30g)", grams: 30 },
      { label: "1 bol (60g)", grams: 60 },
      { label: "100 g", grams: 100 },
    ]);
  }

  // 8. Pain, tranches, biscottes, jambon
  if (/\b(pain|baguette|biscotte|brioche|wrap|tortilla|jambon|bacon)\b/.test(text)) {
    return dedupePresets([
      { label: "1 tranche (30g)", grams: 30 },
      { label: "2 tranches (60g)", grams: 60 },
      { label: "100 g", grams: 100 },
      { label: "150 g", grams: 150 },
    ]);
  }

  // 9. Fruits & légumes unitaires
  if (
    /\b(banane|pomme|poire|orange|kiwi|avocat|tomate|peche|nectarine|mangue|clémentine|clementine)\b/.test(
      text,
    )
  ) {
    return dedupePresets([
      { label: `1 pièce (${def}g)`, grams: def },
      { label: `2 pièces (${def * 2}g)`, grams: def * 2 },
      { label: "100 g", grams: 100 },
      { label: "200 g", grams: 200 },
    ]);
  }

  // 10. Défaut intelligent (viandes, poissons, féculents, plats, fast-food)
  return dedupePresets([
    { label: `1 portion (${def}${unit})`, grams: def },
    { label: `50 ${unit}`, grams: 50 },
    { label: `100 ${unit}`, grams: 100 },
    { label: `150 ${unit}`, grams: 150 },
    { label: `200 ${unit}`, grams: 200 },
  ]);
}

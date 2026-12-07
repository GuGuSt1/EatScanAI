import type { PlannedItem } from "./types";

export interface ShoppingListItem {
  key: string;
  name: string;
  category: string;
  totalGrams: number;
  unit: "g" | "ml";
  occurrences: number;
}

export interface ShoppingListGroup {
  category: string;
  items: ShoppingListItem[];
}

/**
 * Agrège tous les aliments planifiés sur une semaine en une liste de courses
 * consolidée par ingrédient et groupée par rayon.
 */
export function buildWeeklyShoppingList(
  weekDates: string[],
  plannedItems: PlannedItem[],
): ShoppingListGroup[] {
  const dateSet = new Set(weekDates);
  const byKey = new Map<string, ShoppingListItem>();

  for (const item of plannedItems) {
    if (!dateSet.has(item.date)) continue;
    const key = `${item.food.id}:${item.food.baseUnit}`;
    const existing = byKey.get(key);
    if (existing) {
      existing.totalGrams = Math.round(
        existing.totalGrams + item.quantityGrams,
      );
      existing.occurrences += 1;
    } else {
      byKey.set(key, {
        key,
        name: item.food.name,
        category: item.food.category ?? "Autres",
        totalGrams: Math.round(item.quantityGrams),
        unit: item.food.baseUnit,
        occurrences: 1,
      });
    }
  }

  const groupsMap = new Map<string, ShoppingListItem[]>();
  for (const entry of byKey.values()) {
    const list = groupsMap.get(entry.category) ?? [];
    list.push(entry);
    groupsMap.set(entry.category, list);
  }

  const groups: ShoppingListGroup[] = [];
  for (const [category, items] of groupsMap.entries()) {
    items.sort((a, b) => a.name.localeCompare(b.name, "fr"));
    groups.push({ category, items });
  }

  groups.sort((a, b) => a.category.localeCompare(b.category, "fr"));
  return groups;
}

export function formatShoppingListText(groups: ShoppingListGroup[]): string {
  return groups
    .map(
      (g) =>
        `=== ${g.category} ===\n` +
        g.items
          .map((i) => `- ${i.name} : ${i.totalGrams} ${i.unit}`)
          .join("\n"),
    )
    .join("\n\n");
}

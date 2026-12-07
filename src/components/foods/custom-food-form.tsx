"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import type { FoodItem } from "@/modules/foods";
import { emptyFoodNutrition } from "@/modules/nutrition";

interface CustomFoodFormProps {
  onCreate: (food: FoodItem) => void;
  onCancel: () => void;
}

function parseOptionalNumber(raw: string): number | null {
  const trimmed = raw.trim().replace(",", ".");
  if (!trimmed) return null;
  const parsed = Number.parseFloat(trimmed);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export function CustomFoodForm({ onCreate, onCancel }: CustomFoodFormProps) {
  const [name, setName] = useState("");
  const [brand, setBrand] = useState("");
  const [servingGrams, setServingGrams] = useState("100");
  const [calories, setCalories] = useState("");
  const [protein, setProtein] = useState("");
  const [carbs, setCarbs] = useState("");
  const [sugars, setSugars] = useState("");
  const [fiber, setFiber] = useState("");
  const [fat, setFat] = useState("");
  const [saturatedFat, setSaturatedFat] = useState("");
  const [sodium, setSodium] = useState("");
  const [iron, setIron] = useState("");
  const [calcium, setCalcium] = useState("");
  const [vitaminC, setVitaminC] = useState("");
  const [vitaminD, setVitaminD] = useState("");

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;

    const serving = parseOptionalNumber(servingGrams) ?? 100;
    const food: FoodItem = {
      id: `custom:${crypto.randomUUID()}`,
      source: "custom",
      name: name.trim(),
      brand: brand.trim() || "Mon aliment",
      category: "Personnalisé",
      baseUnit: "g",
      defaultServingGrams: serving > 0 ? serving : 100,
      defaultServingLabel: `1 portion (${serving > 0 ? serving : 100} g)`,
      nutritionPer100g: {
        ...emptyFoodNutrition(),
        calories: parseOptionalNumber(calories) ?? 0,
        protein: parseOptionalNumber(protein) ?? 0,
        carbs: parseOptionalNumber(carbs) ?? 0,
        sugars: parseOptionalNumber(sugars),
        fiber: parseOptionalNumber(fiber),
        fat: parseOptionalNumber(fat) ?? 0,
        saturatedFat: parseOptionalNumber(saturatedFat),
        sodium: parseOptionalNumber(sodium),
        iron: parseOptionalNumber(iron),
        calcium: parseOptionalNumber(calcium),
        vitaminC: parseOptionalNumber(vitaminC),
        vitaminD: parseOptionalNumber(vitaminD),
      },
    };

    onCreate(food);
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-xs"
    >
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-semibold">Créer un aliment personnalisé</h3>
          <p className="text-xs text-muted-foreground">
            Renseigne les valeurs pour 100 g (copie directe de l&apos;étiquette nutritionnelle).
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium">Nom de l&apos;aliment *</label>
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ex: Pain protéiné maison"
            className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Marque (optionnel)</label>
          <input
            value={brand}
            onChange={(e) => setBrand(e.target.value)}
            placeholder="Ex: Maison"
            className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "Calories (kcal) *", value: calories, set: setCalories, required: true },
          { label: "Protéines (g) *", value: protein, set: setProtein, required: true },
          { label: "Glucides (g) *", value: carbs, set: setCarbs, required: true },
          { label: "Lipides (g) *", value: fat, set: setFat, required: true },
          { label: "dont Sucres (g)", value: sugars, set: setSugars },
          { label: "Fibres (g)", value: fiber, set: setFiber },
          { label: "AG Saturés (g)", value: saturatedFat, set: setSaturatedFat },
          { label: "Portion standard (g)", value: servingGrams, set: setServingGrams },
          { label: "Sodium (mg)", value: sodium, set: setSodium },
          { label: "Calcium (mg)", value: calcium, set: setCalcium },
          { label: "Fer (mg)", value: iron, set: setIron },
          { label: "Vit. C (mg)", value: vitaminC, set: setVitaminC },
          { label: "Vit. D (µg)", value: vitaminD, set: setVitaminD },
        ].map((field) => (
          <div key={field.label}>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              {field.label}
            </label>
            <input
              type="number"
              step="any"
              min={0}
              required={field.required}
              value={field.value}
              onChange={(e) => field.set(e.target.value)}
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm tabular-nums outline-none focus:border-primary"
            />
          </div>
        ))}
      </div>

      <div className="flex justify-end gap-2 pt-2">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-xl border border-border px-4 py-2 text-sm font-medium text-muted-foreground hover:bg-muted"
        >
          Annuler
        </button>
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90"
        >
          <Plus className="h-4 w-4" />
          Enregistrer l&apos;aliment
        </button>
      </div>
    </form>
  );
}

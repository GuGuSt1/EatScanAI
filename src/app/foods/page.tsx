"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Plus } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CustomFoodForm } from "@/components/foods/custom-food-form";
import { FoodSearchPanel } from "@/components/foods/food-search-panel";
import { useDiary } from "@/modules/diary";

export default function FoodsPage() {
  const { todayIso, customFoods, addCustomFood, addFoodToMeal } = useDiary();
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  function showNotification(message: string) {
    setToast(message);
    setTimeout(() => setToast(null), 2600);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Base alimentaire universelle
          </h1>
          <p className="text-sm text-muted-foreground">
            Recherche parmi les aliments bruts détaillés (Ciqual ANSES) et plus de 3 millions de produits du commerce (Open Food Facts).
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setShowCreateForm((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
          >
            <Plus className="h-4 w-4" />
            Créer un aliment
          </button>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground shadow-xs hover:opacity-90"
          >
            Voir mon journal
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>

      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm font-medium text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {showCreateForm && (
        <CustomFoodForm
          onCreate={(food) => {
            addCustomFood(food);
            setShowCreateForm(false);
            showNotification(`"${food.name}" a été ajouté à tes aliments personnalisés.`);
          }}
          onCancel={() => setShowCreateForm(false)}
        />
      )}

      <Card>
        <CardHeader>
          <CardTitle>Rechercher & ajouter à un repas</CardTitle>
          <CardDescription>
            Sélectionne un aliment pour voir ses 38 nutriments, ajuster le grammage exact et l&apos;ajouter directement à ton journal du jour.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FoodSearchPanel
            defaultDate={todayIso}
            customFoods={customFoods}
            onAddFood={(params) => {
              addFoodToMeal(params);
              showNotification(
                `Ajouté : ${params.quantityGrams} ${params.food.baseUnit} de ${params.food.name}.`,
              );
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}

import { BarChart3 } from "lucide-react";
import { ModulePlaceholder } from "@/components/layout/module-placeholder";

export default function StatsPage() {
  return (
    <ModulePlaceholder
      title="Statistiques & Tendances"
      phase="Phase 5"
      description="Analysez vos apports sur 7 ou 30 jours pour repérer vos équilibres et carences récurrentes."
      icon={BarChart3}
      highlights={[
        "Graphiques d'évolution calories, répartition macros et hydratation (7j / 30j).",
        "Bilan moyen des vitamines et minéraux par rapport aux VNR.",
        "Export complet de vos données en CSV et JSON.",
      ]}
    />
  );
}

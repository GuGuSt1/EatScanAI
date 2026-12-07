# Architecture — EatScanAI

## Principes directeurs

1. **Séparation stricte des responsabilités** :
   - `src/app/` : Routing Next.js App Router, layouts, chargement serveur et endpoints API fins.
   - `src/modules/` : Logique métier par domaine (`nutrition`, `diary`, `foods`, `recipes`, `scanner`, `goals`, `analytics`).
   - `src/db/` : Schéma PostgreSQL normalisé (Drizzle ORM) et connexion.
   - `src/lib/` : Clients et utilitaires transverses (`auth`, `env`, `utils`).
   - `src/components/` : Composants d'interface réutilisables (design system & navigation).

2. **Modèle nutritionnel unifié** :
   - Tous les aliments (Ciqual, Open Food Facts, manuels, IA) partagent la même structure `NutritionProfile` exprimée pour **100g ou 100ml**.
   - Les calculs purs (`scaleNutrition`, `sumNutrition`, `computeDailyReferencePercentages`, `computeBmr`, `computeTdee`) sont isolés dans `src/modules/nutrition/` et couverts par des tests unitaires Vitest.

3. **Intégrité historique (Snapshot)** :
   - Chaque ligne de repas (`meal_items`) enregistre un snapshot JSON (`nutrition_snapshot`) des valeurs calculées au moment de la consommation, afin que l'historique reste exact même si un aliment ou une recette est édité ultérieurement.

## Commandes principales

- `npm run dev` : Lancer le serveur de développement
- `npm run test` : Exécuter les tests unitaires Vitest
- `npm run db:generate` : Générer une migration Drizzle depuis `src/db/schema/`
- `npm run db:push` : Pousser le schéma directement sur PostgreSQL
- `npm run db:studio` : Ouvrir Drizzle Studio pour inspecter la base
- `npm run build` : Compiler l'application en mode production

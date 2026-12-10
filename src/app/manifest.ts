import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "EatScanAI — Suivi nutritionnel haute précision",
    short_name: "EatScanAI",
    description:
      "Compte tes calories, macros, 38 nutriments, plan semaine et scanne tes repas depuis ton iPhone.",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f6f7f4",
    theme_color: "#059669",
    lang: "fr",
    categories: ["health", "fitness", "food", "lifestyle"],
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}

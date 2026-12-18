import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/login", "/foods", "/recipes"],
        disallow: [
          "/api/",
          "/settings",
          "/onboarding",
          "/plan",
          "/stats",
          "/scan",
        ],
      },
    ],
  };
}

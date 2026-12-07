import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

// Charge .env.local en priorité (Next.js / Vercel env pull), puis .env en secours
config({ path: ".env.local" });
config({ path: ".env" });

export default defineConfig({
  out: "./drizzle",
  schema: "./src/db/schema/index.ts",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL ?? "",
  },
  strict: true,
  verbose: true,
});

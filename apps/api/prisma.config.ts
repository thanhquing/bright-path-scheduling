import { defineConfig } from "prisma/config";

// Prisma 7 no longer loads .env itself. Load the repo-root .env when present (host usage);
// real environment variables always win, and containers simply have no .env file.
try {
  process.loadEnvFile(new URL("../../.env", import.meta.url));
} catch {
  // no .env file: rely on the process environment
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // Default only lets `prisma generate` run without a database (e.g. during docker build).
    url: process.env.DATABASE_URL ?? "postgresql://app:app@localhost:5432/app",
  },
});

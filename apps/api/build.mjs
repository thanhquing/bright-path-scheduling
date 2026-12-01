// Bundles the API (and the internal @app/shared TS source) into dist/ for production.
// Third-party dependencies stay external and are installed in the runtime image.
import { readFileSync } from "node:fs";
import { build } from "esbuild";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));

await build({
  entryPoints: { server: "src/server.ts", seed: "prisma/seed.ts" },
  outdir: "dist",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node24",
  sourcemap: true,
  external: Object.keys(pkg.dependencies),
  logLevel: "info",
});

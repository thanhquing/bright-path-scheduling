import { Router } from "express";
import type { PrismaClient } from "../../lib/db";
import { sendError } from "../../lib/http";

const READY_TIMEOUT_MS = 2000;

/** Liveness = process is up. Readiness = process can reach the database. */
export function createHealthRouter(prisma: PrismaClient): Router {
  const router = Router();

  router.get("/live", (_req, res) => {
    res.json({ status: "ok" });
  });

  router.get("/ready", async (req, res) => {
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        prisma.$queryRaw`SELECT 1`,
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error("database timeout")), READY_TIMEOUT_MS);
        }),
      ]);
      res.json({ status: "ok", checks: { database: "ok" } });
    } catch {
      sendError(req, res, 503, "SERVICE_UNAVAILABLE", "Database unavailable");
    } finally {
      clearTimeout(timer);
    }
  });

  return router;
}

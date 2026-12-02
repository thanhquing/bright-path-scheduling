import cors from "cors";
import express, { type Express } from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import type { Config } from "./config";
import type { PrismaClient } from "./lib/db";
import { createEventBus, type EventBus } from "./lib/events";
import { createErrorHandler, notFoundHandler, resolveRequestId, sendError } from "./lib/http";
import type { Logger } from "./lib/logger";
import { createDirectoryRepository } from "./modules/directory/directory.repository";
import { createDirectoryRouter } from "./modules/directory/directory.routes";
import { createDirectoryService } from "./modules/directory/directory.service";
import { createHealthRouter } from "./modules/health/health.routes";
import { registerSchedulingListeners } from "./modules/scheduling/scheduling.listeners";
import { createSchedulingRepository } from "./modules/scheduling/scheduling.repository";
import { createSchedulingRouter } from "./modules/scheduling/scheduling.routes";
import { createSchedulingService } from "./modules/scheduling/scheduling.service";

export interface AppDeps {
  config: Config;
  logger: Logger;
  prisma: PrismaClient;
  events?: EventBus;
}

/** Express app factory: no `listen`, no process side effects. Imported by server.ts and tests. */
export function createApp({ config, logger, prisma, events: providedEvents }: AppDeps): Express {
  const events =
    providedEvents ??
    createEventBus((event, error) => logger.error({ err: error, event }, "event listener failed"));

  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", config.TRUST_PROXY);

  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const id = resolveRequestId(req.headers["x-request-id"]);
        res.setHeader("x-request-id", id);
        return id;
      },
      // Log a minimal request/response summary: no headers, bodies or query strings (PII/secrets).
      serializers: {
        req: (req) => ({ id: req.id, method: req.method, url: req.url?.split("?")[0] }),
        res: (res) => ({ statusCode: res.statusCode }),
      },
      autoLogging: { ignore: (req) => req.url?.startsWith("/api/health") ?? false },
      customLogLevel: (_req, res, err) => {
        if (err || res.statusCode >= 500) return "error";
        if (res.statusCode >= 400) return "warn";
        return "info";
      },
    }),
  );
  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        // No Origin header = same-origin or non-browser client: allow.
        callback(null, !origin || config.CORS_ORIGINS.includes(origin));
      },
    }),
  );
  app.use(express.json({ limit: "100kb" }));

  // Health is mounted before the rate limiter so probes are never throttled.
  app.use("/api/health", createHealthRouter(prisma));

  app.use(
    "/api",
    rateLimit({
      windowMs: config.RATE_LIMIT_WINDOW_MS,
      limit: config.RATE_LIMIT_MAX,
      standardHeaders: "draft-7",
      legacyHeaders: false,
      handler: (req, res) => {
        sendError(req, res, 429, "RATE_LIMITED", "Too many requests, please slow down");
      },
    }),
  );

  const directory = createDirectoryService(createDirectoryRepository(prisma));
  const scheduling = createSchedulingService({
    repository: createSchedulingRepository(prisma),
    directory,
    events,
    now: () => new Date(config.APP_NOW),
  });
  registerSchedulingListeners(events, logger);
  app.use("/api/v1", createDirectoryRouter(directory));
  app.use("/api/v1", createSchedulingRouter(scheduling));

  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));

  return app;
}

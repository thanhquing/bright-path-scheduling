import type { EventBus } from "../../lib/events";
import type { Logger } from "../../lib/logger";

/** Audit log of schedule writes. Ids only — never student names (PII). */
export function registerSchedulingListeners(events: EventBus, logger: Logger): void {
  events.on("lesson.booked", ({ lessonId }) => {
    logger.info({ lessonId, event: "lesson.booked" }, "lesson booked");
  });
  events.on("lesson.moved", ({ lessonId }) => {
    logger.info({ lessonId, event: "lesson.moved" }, "lesson moved");
  });
}

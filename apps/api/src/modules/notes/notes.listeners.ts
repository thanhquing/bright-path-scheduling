import type { EventBus } from "../../lib/events";
import type { Logger } from "../../lib/logger";

/** Reference listener: reacts to `note.created`. Log ids only, never note content. */
export function registerNotesListeners(events: EventBus, logger: Logger): void {
  events.on("note.created", ({ id }) => {
    logger.info({ noteId: id, event: "note.created" }, "note created");
  });
}

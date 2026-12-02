/**
 * Small typed in-process domain event bus (modular monolith).
 * Use it when a module needs to tell others "this happened" without waiting for an answer.
 * Listeners run after `emit` returns control to the caller's event-loop turn; a failing
 * listener is reported via `onError` and never breaks the emitter.
 */

export interface DomainEvents {
  "lesson.booked": { lessonId: string; occurredAt: string };
  /** Future consumers: tutor notification, "a slot opened" for the waitlist. */
  "lesson.moved": { lessonId: string; occurredAt: string };
}

type Handler<T> = (payload: T) => void | Promise<void>;

export interface EventBus<E extends object = DomainEvents> {
  on<K extends keyof E>(event: K, handler: Handler<E[K]>): () => void;
  emit<K extends keyof E>(event: K, payload: E[K]): void;
}

export function createEventBus<E extends object = DomainEvents>(
  onError: (event: keyof E, error: unknown) => void = () => {},
): EventBus<E> {
  const handlers = new Map<keyof E, Set<Handler<never>>>();

  return {
    on(event, handler) {
      const set = handlers.get(event) ?? new Set();
      set.add(handler as Handler<never>);
      handlers.set(event, set);
      return () => {
        set.delete(handler as Handler<never>);
      };
    },
    emit(event, payload) {
      for (const handler of handlers.get(event) ?? []) {
        queueMicrotask(() => {
          Promise.resolve()
            .then(() => (handler as Handler<typeof payload>)(payload))
            .catch((error: unknown) => onError(event, error));
        });
      }
    },
  };
}

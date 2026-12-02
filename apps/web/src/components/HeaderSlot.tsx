import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { useOutletContext } from "react-router";

export interface HeaderSlotContext {
  /** Right-hand end of the app header, owned by the layout. */
  headerSlot: HTMLElement | null;
}

/** Renders `children` in the app header when there is one, else in place (e.g. page under test). */
export function HeaderSlot({ children }: { children: ReactNode }) {
  const context = useOutletContext<HeaderSlotContext | null | undefined>();
  const target = context?.headerSlot;
  return target ? createPortal(children, target) : children;
}

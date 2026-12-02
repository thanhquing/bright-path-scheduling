import { useState } from "react";
import { Link, Outlet } from "react-router";
import type { HeaderSlotContext } from "../components/HeaderSlot";

export function Layout() {
  const [headerSlot, setHeaderSlot] = useState<HTMLElement | null>(null);
  const context: HeaderSlotContext = { headerSlot };

  return (
    <div className="flex h-dvh flex-col text-slate-900">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2"
      >
        Skip to content
      </a>
      <header className="shrink-0 border-b border-slate-200 bg-white">
        <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-1">
          <Link
            to="/"
            className="flex items-center gap-2 whitespace-nowrap rounded text-base font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
          >
            <span aria-hidden="true" className="size-2.5 rounded-sm bg-indigo-600" />
            Bright Path · Schedule
          </Link>
          <div ref={setHeaderSlot} className="flex items-center" />
        </div>
      </header>
      <main id="main" className="flex min-h-0 flex-1 flex-col">
        <Outlet context={context} />
      </main>
    </div>
  );
}

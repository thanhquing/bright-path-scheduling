import { Link, Outlet } from "react-router";

export function Layout() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:rounded focus:bg-white focus:px-3 focus:py-2"
      >
        Skip to content
      </a>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center px-4 py-3">
          <Link to="/" className="text-lg font-semibold tracking-tight">
            Bright Path · Schedule
          </Link>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-5xl px-4 py-4">
        <Outlet />
      </main>
    </div>
  );
}

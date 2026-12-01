export function Spinner({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" className="flex items-center gap-2 py-6 text-sm text-slate-600">
      <span
        aria-hidden="true"
        className="inline-block size-4 rounded-full border-2 border-slate-300 border-t-slate-700 motion-safe:animate-spin"
      />
      <span>{label}…</span>
    </div>
  );
}

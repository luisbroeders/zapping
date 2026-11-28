export type SP = Promise<{ ok?: string; error?: string; q?: string }>;

export async function Flash({ searchParams }: { searchParams: SP }) {
  const { ok, error } = await searchParams;
  if (!ok && !error) return null;
  return (
    <p
      role={error ? "alert" : "status"}
      className={`mb-6 rounded-xl border px-4 py-3 text-sm ${error ? "border-live text-live" : "border-emerald-500/60 text-emerald-600 dark:text-emerald-400"}`}
    >
      {error ?? ok}
    </p>
  );
}

export function PageHeader({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="mb-6">
      <h1 className="font-display text-3xl font-extrabold tracking-tight">{title}</h1>
      {children && <p className="mt-1 max-w-2xl text-sm text-muted">{children}</p>}
    </div>
  );
}

export function Toggle({ name, label, defaultChecked }: { name: string; label: string; defaultChecked?: boolean }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="h-4 w-4 accent-[var(--accent)]" />
      {label}
    </label>
  );
}

export function SubmitButton({ children, variant = "primary" }: { children: React.ReactNode; variant?: "primary" | "ghost" | "danger" }) {
  return (
    <button type="submit" className={variant === "primary" ? "btn-primary" : variant === "danger" ? "btn-danger" : "btn-ghost"}>
      {children}
    </button>
  );
}

import type { TvRow } from "@/lib/feed/types";

function fmt(iso: string, tz: string) {
  return new Intl.DateTimeFormat("es-AR", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
}

/** Grilla "ahora / después" por canal, al estilo de una guía de TV. */
export function TvGuide({ rows, tz }: { rows: TvRow[]; tz: string }) {
  if (!rows.length) {
    return <p className="text-sm text-muted">No hay canales que coincidan. Agregalos desde el backoffice.</p>;
  }
  return (
    <div className="overflow-hidden rounded-2xl border border-line">
      <div className="hidden grid-cols-[180px_1fr_1fr_auto] gap-4 border-b border-line bg-surface-2 px-4 py-2 text-xs font-medium text-muted md:grid">
        <span>Canal</span>
        <span>Ahora</span>
        <span>Después</span>
        <span className="sr-only">Acción</span>
      </div>
      <ul className="divide-y divide-line bg-surface">
        {rows.map((r) => (
          <li key={r.id} className="grid grid-cols-1 gap-2 px-4 py-3 md:grid-cols-[180px_1fr_1fr_auto] md:items-center md:gap-4">
            <div className="flex items-center gap-2.5">
              <span
                className="grid h-9 w-9 shrink-0 place-items-center rounded-lg font-display text-xs font-bold text-white"
                style={{ background: r.color }}
                aria-hidden
              >
                {r.name.slice(0, 3)}
              </span>
              <div className="min-w-0">
                <div className="truncate font-semibold">
                  {r.name}
                  {r.favorite && <span className="ml-1 text-accent" title="Favorito">★</span>}
                </div>
                <div className="text-xs text-muted">
                  {r.category}
                  {r.isDemo && <span className="ml-1.5 rounded border border-dashed border-line px-1">Ejemplo</span>}
                </div>
              </div>
            </div>

            <div className="min-w-0">
              {r.now ? (
                <>
                  <div className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 shrink-0 animate-blink rounded-full bg-live" aria-hidden />
                    <span className="truncate font-medium">{r.now.title}</span>
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-xs text-muted tabular">
                    <span>
                      {fmt(r.now.startsAt!, tz)}–{fmt(r.now.endsAt!, tz)}
                    </span>
                    <span className="h-1 w-16 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                      <span className="block h-full bg-live" style={{ width: `${Math.round((r.now.progress ?? 0) * 100)}%` }} />
                    </span>
                  </div>
                </>
              ) : (
                <span className="text-sm text-muted">Sin programación cargada</span>
              )}
            </div>

            <div className="min-w-0 text-sm">
              {r.next ? (
                <>
                  <span className="mr-1.5 text-muted tabular">{fmt(r.next.startsAt!, tz)}</span>
                  <span className="truncate">{r.next.title}</span>
                </>
              ) : (
                <span className="text-muted">—</span>
              )}
            </div>

            <a
              href={r.watchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="justify-self-start rounded-lg border border-line px-3 py-1.5 text-sm font-semibold hover:border-accent hover:text-accent md:justify-self-end"
            >
              Ver en {r.name}
              <span className="sr-only"> (se abre en una pestaña nueva)</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

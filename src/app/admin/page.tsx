import { Flash, PageHeader, type SP } from "@/components/admin/ui";
import { env, integrationConfig } from "@/lib/env";
import { getStatuses, recentLogs, SOURCE_LABELS, SOURCES } from "@/lib/integrations/status";
import { syncAction } from "./actions";
import { formatDateTime, timeAgo } from "@/lib/time";

const HEALTH: Record<string, { label: string; cls: string }> = {
  OK: { label: "Funcionando", cls: "bg-emerald-500" },
  ERROR: { label: "Con error", cls: "bg-live" },
  DEMO: { label: "Datos de ejemplo", cls: "bg-accent" },
  DISABLED: { label: "Desactivada", cls: "bg-muted" },
  NEVER_RUN: { label: "Sin ejecutar", cls: "bg-muted" },
};

const ENV_VARS: { name: string; configured: (c: ReturnType<typeof integrationConfig>) => boolean; help: string }[] = [
  { name: "YOUTUBE_API_KEY", configured: (c) => c.youtube, help: "Google Cloud Console → YouTube Data API v3 → Credenciales. Sin clave se usa el RSS público (sin lives)." },
  { name: "TMDB_READ_ACCESS_TOKEN o TMDB_API_KEY", configured: (c) => c.tmdb, help: "themoviedb.org → Configuración → API. Catálogo, imágenes, series y disponibilidad básica." },
  { name: "JUSTWATCH_PARTNER_TOKEN", configured: (c) => c.justwatch, help: "Opcional. Requiere acuerdo de partner con JustWatch. Agrega deep links por plataforma." },
  { name: "THESPORTSDB_API_KEY", configured: (c) => c.sportsHasOwnKey, help: "Opcional. Sin clave se usa la clave pública de prueba (limitada)." },
  { name: "CRON_SECRET", configured: () => Boolean(env().CRON_SECRET), help: "Protege /api/cron/sync para las tareas programadas." },
];

export default async function AdminHome({ searchParams }: { searchParams: SP }) {
  const [statuses, logs] = await Promise.all([getStatuses(), recentLogs(15)]);
  const cfg = integrationConfig();
  const now = new Date();
  const tz = env().APP_TIMEZONE;

  return (
    <>
      <PageHeader title="Integraciones">
        Cada fuente se sincroniza sola en segundo plano. Si una falla, la landing sigue mostrando lo último guardado.
        {env().DEMO_MODE && " El modo de ejemplo está activo: las fuentes sin credenciales muestran datos ficticios."}
      </PageHeader>
      <Flash searchParams={searchParams} />

      <div className="panel overflow-x-auto p-0">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="border-b border-line text-left text-xs text-muted">
            <tr>
              <th className="px-5 py-3 font-medium">Fuente</th>
              <th className="px-3 py-3 font-medium">Estado</th>
              <th className="px-3 py-3 font-medium">Última actualización</th>
              <th className="px-3 py-3 font-medium">Ítems</th>
              <th className="px-5 py-3 text-right font-medium">
                <form action={syncAction}>
                  <input type="hidden" name="source" value="all" />
                  <button type="submit" className="btn-primary">
                    Actualizar todo
                  </button>
                </form>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {SOURCES.map((s) => {
              const st = statuses[s];
              const h = HEALTH[st?.health ?? "NEVER_RUN"];
              return (
                <tr key={s} className="align-top">
                  <td className="px-5 py-4 font-medium">{SOURCE_LABELS[s]}</td>
                  <td className="px-3 py-4">
                    <span className="inline-flex items-center gap-2">
                      <span className={`h-2 w-2 rounded-full ${h.cls}`} aria-hidden />
                      {h.label}
                    </span>
                    {st?.lastError && <p className="mt-1 max-w-sm break-words text-xs text-muted">{st.lastError}</p>}
                  </td>
                  <td className="px-3 py-4 tabular">
                    {st?.lastSuccessAt ? (
                      <>
                        {timeAgo(st.lastSuccessAt, now)}
                        <span className="block text-xs text-muted">{formatDateTime(st.lastSuccessAt, tz)}</span>
                      </>
                    ) : (
                      <span className="text-muted">Nunca</span>
                    )}
                  </td>
                  <td className="px-3 py-4 tabular">{st?.itemsUpdated ?? 0}</td>
                  <td className="px-5 py-4 text-right">
                    <form action={syncAction}>
                      <input type="hidden" name="source" value={s} />
                      <button type="submit" className="btn-ghost">
                        Actualizar
                      </button>
                    </form>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <section className="panel">
          <h2 className="font-display text-lg font-bold">Claves de API</h2>
          <p className="mt-1 text-sm text-muted">
            Se configuran como variables de entorno en el servidor (archivo <code>.env</code> o el panel de tu hosting). Nunca se envían al navegador.
          </p>
          <ul className="mt-4 space-y-3 text-sm">
            {ENV_VARS.map((v) => (
              <li key={v.name} className="flex gap-3">
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${v.configured(cfg) ? "bg-emerald-500" : "bg-muted"}`} aria-hidden />
                <div>
                  <code className="font-semibold">{v.name}</code>
                  <span className="ml-2 text-muted">{v.configured(cfg) ? "configurada" : "sin configurar"}</span>
                  <p className="text-muted">{v.help}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
        <section className="panel">
          <h2 className="font-display text-lg font-bold">Registro reciente</h2>
          <ul className="mt-3 divide-y divide-line text-sm">
            {logs.map((l) => (
              <li key={l.id} className="flex gap-3 py-2">
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${l.ok ? "bg-emerald-500" : "bg-live"}`} aria-hidden />
                <div className="min-w-0">
                  <span className="font-medium">{l.source}</span> <span className="text-xs text-muted tabular">{formatDateTime(l.createdAt, tz)}</span>
                  <p className="break-words text-muted">{l.message}</p>
                </div>
              </li>
            ))}
            {!logs.length && <li className="py-2 text-muted">Todavía no hubo sincronizaciones.</li>}
          </ul>
        </section>
      </div>
    </>
  );
}

import { and, desc, eq, ilike } from "drizzle-orm";
import { db } from "@/db";
import { listItems, titles } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { integrationConfig } from "@/lib/env";
import * as tmdb from "@/lib/integrations/tmdb";
import { Flash, PageHeader, SubmitButton, type SP } from "@/components/admin/ui";
import { followTmdbSeriesAction, toggleFollowTitleAction } from "../actions";

export default async function SeriesPage({ searchParams }: { searchParams: SP }) {
  const s = await requireAdmin();
  const { q } = await searchParams;
  const query = (q ?? "").trim().slice(0, 80);
  const following = await db
    .select({ t: titles })
    .from(listItems)
    .innerJoin(titles, eq(listItems.titleId, titles.id))
    .where(and(eq(listItems.userId, s.sub), eq(listItems.kind, "FOLLOWING")));
  const followingIds = new Set(following.map((f) => f.t.id));

  const local = query
    ? await db.select().from(titles).where(and(eq(titles.type, "SERIES"), ilike(titles.title, `%${query.replace(/[%_]/g, "")}%`))).orderBy(desc(titles.popularity)).limit(20)
    : [];
  let remote: tmdb.TmdbListItem[] = [];
  let remoteError: string | null = null;
  if (query && integrationConfig().tmdb) {
    try {
      remote = (await tmdb.searchMulti(query)).filter((r) => r.media_type === "tv").slice(0, 10);
    } catch (e) {
      remoteError = (e as Error).message;
    }
  }

  return (
    <>
      <PageHeader title="Series que sigo">Cuando sale un episodio nuevo de estas series aparece en la sección &quot;Nuevos episodios&quot;.</PageHeader>
      <Flash searchParams={searchParams} />

      <section className="panel mb-6">
        <h2 className="font-display text-lg font-bold">Siguiendo</h2>
        <ul className="mt-3 divide-y divide-line">
          {following.map(({ t }) => (
            <li key={t.id} className="flex items-center justify-between gap-3 py-2.5">
              <div>
                <div className="font-medium">
                  {t.title} {t.year && <span className="text-muted">({t.year})</span>}
                  {t.source === "DEMO" && <span className="ml-2 rounded border border-dashed border-line px-1.5 text-xs text-muted">Ejemplo</span>}
                </div>
                <div className="text-xs text-muted">
                  {t.lastEpisodeLabel ? `Último: ${t.lastEpisodeLabel}` : "Sin datos de episodios"}
                  {t.nextEpisodeLabel ? `, próximo: ${t.nextEpisodeLabel}` : ""}
                </div>
              </div>
              <form action={toggleFollowTitleAction}>
                <input type="hidden" name="titleId" value={t.id} />
                <SubmitButton variant="danger">Dejar de seguir</SubmitButton>
              </form>
            </li>
          ))}
          {!following.length && <li className="py-2 text-sm text-muted">No seguís ninguna serie todavía.</li>}
        </ul>
      </section>

      <section className="panel">
        <h2 className="font-display text-lg font-bold">Buscar una serie</h2>
        <form className="mt-3 flex gap-2" method="get">
          <input name="q" defaultValue={query} className="field" placeholder="Nombre de la serie" />
          <SubmitButton variant="ghost">Buscar</SubmitButton>
        </form>
        {!integrationConfig().tmdb && <p className="mt-2 text-sm text-muted">Configurá TMDB para buscar en todo el catálogo; ahora se busca solo entre los títulos guardados.</p>}
        {remoteError && <p className="mt-2 text-sm text-live">{remoteError}</p>}

        {query && (
          <ul className="mt-4 divide-y divide-line">
            {local.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 py-2.5">
                <span>
                  {t.title} {t.year && <span className="text-muted">({t.year})</span>}
                </span>
                <form action={toggleFollowTitleAction}>
                  <input type="hidden" name="titleId" value={t.id} />
                  <SubmitButton variant={followingIds.has(t.id) ? "danger" : "ghost"}>{followingIds.has(t.id) ? "Dejar de seguir" : "Seguir"}</SubmitButton>
                </form>
              </li>
            ))}
            {remote
              .filter((r) => !local.some((l) => l.tmdbId === r.id))
              .map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 py-2.5">
                  <span>
                    {r.name} {r.first_air_date && <span className="text-muted">({r.first_air_date.slice(0, 4)})</span>}
                    <span className="ml-2 text-xs text-muted">TMDB</span>
                  </span>
                  <form action={followTmdbSeriesAction}>
                    <input type="hidden" name="tmdbId" value={r.id} />
                    <SubmitButton variant="ghost">Seguir</SubmitButton>
                  </form>
                </li>
              ))}
            {!local.length && !remote.length && <li className="py-2 text-sm text-muted">Sin resultados para &quot;{query}&quot;.</li>}
          </ul>
        )}
      </section>
    </>
  );
}

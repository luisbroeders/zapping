import { asc, and, eq, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import { tvChannels, tvPrograms } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { dateKey } from "@/lib/time";
import { env } from "@/lib/env";
import { Flash, PageHeader, SubmitButton, Toggle, type SP } from "@/components/admin/ui";
import { clearScheduleAction, createTvChannelAction, deleteTvChannelAction, importScheduleAction, updateTvChannelAction } from "../actions";

export default async function CanalesPage({ searchParams }: { searchParams: SP }) {
  await requireAdmin();
  const channels = await db.select().from(tvChannels).orderBy(asc(tvChannels.sortOrder));
  const counts = await db
    .select({ channelId: tvPrograms.channelId, source: tvPrograms.source, n: sql<number>`count(*)::int` })
    .from(tvPrograms)
    .where(gte(tvPrograms.endsAt, new Date()))
    .groupBy(tvPrograms.channelId, tvPrograms.source);
  const today = dateKey(new Date(), env().APP_TIMEZONE);
  const example = `fecha,inicio,fin,titulo,categoria,descripcion\n${today},20:00,21:30,Noticiero central,Noticias,Las noticias del día\n${today},21:30,23:00,Ficción de la noche,Ficción,`;

  return (
    <>
      <PageHeader title="Canales de TV">
        No hay una API pública confiable con la grilla de los canales argentinos, así que la programación se carga acá en CSV o JSON. Importar un
        día reemplaza lo que hubiera cargado para ese día.
      </PageHeader>
      <Flash searchParams={searchParams} />

      <ul className="space-y-4">
        {channels.map((c) => {
          const manual = counts.find((x) => x.channelId === c.id && x.source === "MANUAL")?.n ?? 0;
          const demo = counts.find((x) => x.channelId === c.id && x.source === "DEMO")?.n ?? 0;
          return (
            <li key={c.id} className="panel">
              <form action={updateTvChannelAction} className="grid gap-3 md:grid-cols-[1fr_2fr_1fr_auto] md:items-end">
                <input type="hidden" name="id" value={c.id} />
                <label>
                  <span className="label">Nombre</span>
                  <input name="name" defaultValue={c.name} required className="field" />
                </label>
                <label>
                  <span className="label">Enlace oficial en vivo</span>
                  <input name="watchUrl" defaultValue={c.watchUrl} required className="field" />
                </label>
                <label>
                  <span className="label">Categoría</span>
                  <input name="category" defaultValue={c.category ?? ""} className="field" />
                </label>
                <div className="flex items-end gap-2">
                  <input type="color" name="color" defaultValue={c.color} aria-label="Color" className="h-9 w-12 rounded border border-line bg-surface" />
                  <SubmitButton>Guardar</SubmitButton>
                </div>
                <div className="flex flex-wrap gap-4 md:col-span-full">
                  <Toggle name="favorite" label="Favorito" defaultChecked={c.favorite} />
                  <Toggle name="enabled" label="Mostrar" defaultChecked={c.enabled} />
                  <span className="text-sm text-muted">
                    {manual ? `${manual} programas cargados` : demo ? "Mostrando grilla de ejemplo" : "Sin programación"}
                  </span>
                </div>
              </form>

              <details className="mt-4 rounded-xl border border-line">
                <summary className="cursor-pointer px-4 py-2.5 text-sm font-semibold">Cargar programación</summary>
                <form action={importScheduleAction} className="space-y-3 border-t border-line p-4">
                  <input type="hidden" name="channelId" value={c.id} />
                  <textarea name="content" rows={6} required className="field font-mono text-xs" placeholder={example} />
                  <p className="text-xs text-muted">
                    Una fila por programa, en hora de Argentina. Columnas: fecha (AAAA-MM-DD), inicio y fin (HH:MM), título, categoría y descripción. Si
                    el fin es menor que el inicio, se toma como el día siguiente. También acepta un array JSON con las mismas claves.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <SubmitButton>Importar</SubmitButton>
                  </div>
                </form>
                <div className="flex flex-wrap gap-2 border-t border-line p-4">
                  <form action={clearScheduleAction}>
                    <input type="hidden" name="channelId" value={c.id} />
                    <SubmitButton variant="ghost">Borrar programación</SubmitButton>
                  </form>
                  <form action={deleteTvChannelAction}>
                    <input type="hidden" name="id" value={c.id} />
                    <SubmitButton variant="danger">Eliminar canal</SubmitButton>
                  </form>
                </div>
              </details>
            </li>
          );
        })}
      </ul>

      <form action={createTvChannelAction} className="panel mt-8 grid gap-3 md:grid-cols-[1fr_2fr_1fr_auto] md:items-end">
        <h2 className="font-display text-lg font-bold md:col-span-full">Agregar canal</h2>
        <label>
          <span className="label">Nombre</span>
          <input name="name" required className="field" placeholder="América TV" />
        </label>
        <label>
          <span className="label">Enlace oficial en vivo</span>
          <input name="watchUrl" required className="field" placeholder="https://" />
        </label>
        <label>
          <span className="label">Categoría</span>
          <input name="category" className="field" placeholder="Aire, Noticias, Deportes…" />
        </label>
        <div className="flex items-end gap-2">
          <input type="color" name="color" defaultValue="#334155" aria-label="Color" className="h-9 w-12 rounded border border-line bg-surface" />
          <input type="hidden" name="enabled" value="on" />
          <SubmitButton>Agregar</SubmitButton>
        </div>
      </form>
    </>
  );
}

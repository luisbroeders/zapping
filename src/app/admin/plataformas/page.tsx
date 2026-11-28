import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { platforms, subscriptions } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { getOwner } from "@/lib/owner";
import { REGIONS } from "@/lib/genres";
import { Flash, PageHeader, SubmitButton, Toggle, type SP } from "@/components/admin/ui";
import { createPlatformAction, updatePlatformAction, updateRegionAction } from "../actions";

const KIND: Record<string, string> = { SVOD: "Suscripción", AVOD: "Gratis con publicidad", VIDEO: "Video", SPORTS: "Deportes", TV: "TV" };

export default async function PlataformasPage({ searchParams }: { searchParams: SP }) {
  const s = await requireAdmin();
  const owner = await getOwner();
  const [list, subs] = await Promise.all([
    db.select().from(platforms).orderBy(asc(platforms.sortOrder)),
    db.select().from(subscriptions).where(eq(subscriptions.userId, s.sub)),
  ]);
  const subscribed = new Set(subs.filter((x) => x.active).map((x) => x.platformId));

  return (
    <>
      <PageHeader title="Plataformas">
        Marcá en cuáles tenés suscripción activa: las recomendaciones y novedades solo muestran lo que podés ver. El enlace de búsqueda usa{" "}
        <code>{"{q}"}</code> donde va el título.
      </PageHeader>
      <Flash searchParams={searchParams} />

      <form action={updateRegionAction} className="panel mb-6 flex flex-wrap items-end gap-3">
        <label className="min-w-[200px]">
          <span className="label">País del catálogo</span>
          <select name="region" defaultValue={owner?.region ?? "AR"} className="field">
            {Object.entries(REGIONS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <SubmitButton variant="ghost">Guardar país</SubmitButton>
        <p className="w-full text-sm text-muted">La disponibilidad de cada título cambia según el país.</p>
      </form>

      <ul className="space-y-3">
        {list.map((p) => (
          <li key={p.id}>
            <form action={updatePlatformAction} className="panel grid gap-4 md:grid-cols-[200px_1fr_1fr_auto] md:items-end">
              <input type="hidden" name="id" value={p.id} />
              <div>
                <div className="flex items-center gap-2 font-semibold">
                  <span className="h-3 w-3 rounded-full" style={{ background: p.color }} aria-hidden />
                  {p.name}
                </div>
                <div className="text-xs text-muted">
                  {KIND[p.kind]}
                  {p.tmdbProviderId ? `, TMDB ${p.tmdbProviderId}` : ""}
                </div>
                <div className="mt-2 flex flex-col gap-1">
                  <Toggle name="subscribed" label="Tengo suscripción" defaultChecked={subscribed.has(p.id)} />
                  <Toggle name="enabled" label="Mostrar en la landing" defaultChecked={p.enabled} />
                </div>
              </div>
              <label>
                <span className="label">Sitio oficial</span>
                <input name="homeUrl" defaultValue={p.homeUrl} className="field" required />
              </label>
              <label>
                <span className="label">Búsqueda oficial (opcional)</span>
                <input name="searchUrlTemplate" defaultValue={p.searchUrlTemplate ?? ""} placeholder="https://…?q={q}" className="field" />
              </label>
              <div className="flex items-end gap-2">
                <label>
                  <span className="label">Color</span>
                  <input type="color" name="color" defaultValue={p.color} className="h-9 w-12 rounded border border-line bg-surface" />
                </label>
                <SubmitButton>Guardar</SubmitButton>
              </div>
            </form>
          </li>
        ))}
      </ul>

      <form action={createPlatformAction} className="panel mt-8 grid gap-4 md:grid-cols-[1fr_180px_1fr_auto_auto] md:items-end">
        <h2 className="font-display text-lg font-bold md:col-span-full">Agregar plataforma</h2>
        <label>
          <span className="label">Nombre</span>
          <input name="name" required className="field" placeholder="Crunchyroll" />
        </label>
        <label>
          <span className="label">Tipo</span>
          <select name="kind" className="field">
            {Object.entries(KIND).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="label">Sitio oficial</span>
          <input name="homeUrl" required className="field" placeholder="https://" />
        </label>
        <label>
          <span className="label">Color</span>
          <input type="color" name="color" defaultValue="#64748b" className="h-9 w-12 rounded border border-line bg-surface" />
        </label>
        <SubmitButton>Agregar</SubmitButton>
      </form>
    </>
  );
}

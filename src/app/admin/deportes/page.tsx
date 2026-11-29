import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { followedSports, platforms, sportChannelMappings, sports, userSports } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { Flash, PageHeader, SubmitButton, type SP } from "@/components/admin/ui";
import { addFollowAction, deleteFollowAction, updateChannelMappingAction, updateFollowAction, updateSportsAction } from "../actions";

const TYPE: Record<string, string> = { COMPETITION: "Liga o torneo", TEAM: "Equipo", PLAYER: "Jugador/a" };

export default async function DeportesPage({ searchParams }: { searchParams: SP }) {
  const s = await requireAdmin();
  const [allSports, mine, follows, plats, channelMaps] = await Promise.all([
    db.select().from(sports).orderBy(asc(sports.sortOrder)),
    db.select().from(userSports).where(eq(userSports.userId, s.sub)),
    db.query.followedSports.findMany({ where: eq(followedSports.userId, s.sub), with: { sport: true } }),
    db.select().from(platforms).orderBy(asc(platforms.sortOrder)),
    db.select().from(sportChannelMappings).orderBy(asc(sportChannelMappings.channelName)),
  ]);
  const platformName = new Map(plats.map((p) => [p.id, p.name]));
  const mineSet = new Set(mine.map((m) => m.sportId));
  const platformOptions = (
    <>
      <option value="">Sin definir</option>
      {plats.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
    </>
  );

  return (
    <>
      <PageHeader title="Deportes">
        La agenda viene de Olé. En la landing se muestran los eventos de los deportes que seguís que se pueden ver en tus plataformas;
        los equipos que seguís aparecen primero.
      </PageHeader>
      <Flash searchParams={searchParams} />

      <form action={updateSportsAction} className="panel mb-6">
        <h2 className="font-display text-lg font-bold">Deportes que seguís</h2>
        <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
          {allSports.map((sp) => (
            <label key={sp.id} className="inline-flex items-center gap-2 text-sm">
              <input type="checkbox" name="sports" value={sp.id} defaultChecked={mineSet.has(sp.id)} className="h-4 w-4 accent-[var(--accent)]" />
              {sp.icon} {sp.name}
            </label>
          ))}
        </div>
        <div className="mt-4">
          <SubmitButton variant="ghost">Guardar deportes</SubmitButton>
        </div>
      </form>

      <section className="panel mb-6 p-0">
        <h2 className="px-5 pt-5 font-display text-lg font-bold">Canales de la agenda</h2>
        <p className="px-5 pt-1 text-sm text-muted">
          Asociá cada canal con la plataforma donde lo mirás. Un evento muestra un botón &quot;Ver en …&quot; por cada plataforma que tengas
          activa; los canales sin plataforma aparecen solo con su nombre. Si un evento tiene canales asociados pero ninguno en tus
          plataformas activas, no se muestra.
        </p>
        <ul className="mt-3 divide-y divide-line">
          {channelMaps.map((m) => (
            <li key={m.id} className="flex flex-wrap items-end gap-3 px-5 py-3">
              <div className="min-w-[200px] flex-1">
                <div className="font-medium">{m.channelName}</div>
                <div className="text-xs text-muted">
                  {m.channelSlug}, {m.platformId ? `se ve en ${platformName.get(m.platformId) ?? "?"}` : "sin plataforma"}
                </div>
              </div>
              <form action={updateChannelMappingAction} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="id" value={m.id} />
                <label>
                  <span className="text-xs text-muted">Plataforma</span>
                  <select name="platformId" defaultValue={m.platformId ?? ""} className="field py-1.5">
                    <option value="">Sin plataforma</option>
                    {plats.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
                <SubmitButton variant="ghost">Guardar</SubmitButton>
              </form>
            </li>
          ))}
          {!channelMaps.length && (
            <li className="px-5 py-4 text-sm text-muted">Todavía no se detectaron canales. Actualizá Deportes desde Integraciones.</li>
          )}
        </ul>
      </section>

      <section className="panel p-0">
        <h2 className="px-5 pt-5 font-display text-lg font-bold">Ligas, equipos y jugadores</h2>
        <ul className="mt-3 divide-y divide-line">
          {follows.map((f) => (
            <li key={f.id} className="flex flex-wrap items-end gap-3 px-5 py-3">
              <div className="min-w-[200px] flex-1">
                <div className="font-medium">{f.name}</div>
                <div className="text-xs text-muted">
                  {f.sport.icon} {f.sport.name}, {TYPE[f.type]}
                  {f.externalId ? `, ID ${f.externalId}` : ""}
                </div>
              </div>
              <form action={updateFollowAction} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="id" value={f.id} />
                <label>
                  <span className="text-xs text-muted">Dónde lo miro</span>
                  <select name="preferredPlatformId" defaultValue={f.preferredPlatformId ?? ""} className="field py-1.5">
                    {platformOptions}
                  </select>
                </label>
                <label>
                  <span className="text-xs text-muted">Aviso (min antes)</span>
                  <input type="number" name="reminderMinutes" min={0} max={1440} defaultValue={f.reminderMinutes ?? 15} className="field w-24 py-1.5" />
                </label>
                <SubmitButton variant="ghost">Guardar</SubmitButton>
              </form>
              <form action={deleteFollowAction}>
                <input type="hidden" name="id" value={f.id} />
                <SubmitButton variant="danger">Quitar</SubmitButton>
              </form>
            </li>
          ))}
          {!follows.length && <li className="px-5 py-4 text-sm text-muted">Todavía no seguís nada.</li>}
        </ul>
      </section>

      <form action={addFollowAction} className="panel mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <h2 className="font-display text-lg font-bold sm:col-span-full">Seguir algo nuevo</h2>
        <label>
          <span className="label">Deporte</span>
          <select name="sportId" className="field" required>
            {allSports.map((sp) => (
              <option key={sp.id} value={sp.id}>
                {sp.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="label">Tipo</span>
          <select name="type" className="field">
            {Object.entries(TYPE).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="label">Nombre</span>
          <input name="name" required className="field" placeholder="Copa Libertadores, San Lorenzo…" />
        </label>
        <label>
          <span className="label">ID externo (opcional)</span>
          <input name="externalId" className="field" placeholder="ID de la liga o del equipo en el proveedor" />
        </label>
        <label>
          <span className="label">Dónde lo miro</span>
          <select name="preferredPlatformId" className="field">
            {platformOptions}
          </select>
        </label>
        <label>
          <span className="label">Aviso previo (minutos)</span>
          <input type="number" name="reminderMinutes" min={0} max={1440} defaultValue={15} className="field" />
        </label>
        <div className="sm:col-span-full">
          <SubmitButton>Seguir</SubmitButton>
        </div>
      </form>
    </>
  );
}

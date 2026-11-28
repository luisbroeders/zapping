import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { youtubeChannels } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { integrationConfig } from "@/lib/env";
import { youtubeChannelUrl } from "@/lib/links";
import { timeAgo } from "@/lib/time";
import { Flash, PageHeader, SubmitButton, Toggle, type SP } from "@/components/admin/ui";
import { addChannelAction, deleteChannelAction, moveChannelAction, updateChannelAction } from "../actions";

export default async function YouTubePage({ searchParams }: { searchParams: SP }) {
  const s = await requireAdmin();
  const channels = await db.select().from(youtubeChannels).where(eq(youtubeChannels.userId, s.sub)).orderBy(asc(youtubeChannels.priority));
  const hasKey = integrationConfig().youtube;

  return (
    <>
      <PageHeader title="Canales de YouTube">
        Los de arriba aparecen primero.{" "}
        {hasKey
          ? "Con la API key configurada se detectan lives y transmisiones programadas."
          : "Sin YOUTUBE_API_KEY se leen los últimos videos por RSS (sin lives) y hay que agregar los canales por ID."}
      </PageHeader>
      <Flash searchParams={searchParams} />

      <form action={addChannelAction} className="panel mb-6 grid gap-4 md:grid-cols-[2fr_1fr_1fr_auto] md:items-end">
        <label>
          <span className="label">Canal</span>
          <input name="input" required className="field" placeholder={hasKey ? "@canal, UC… o URL del canal" : "ID del canal (UC…)"} />
        </label>
        {!hasKey && (
          <label>
            <span className="label">Nombre</span>
            <input name="title" className="field" placeholder="Cómo querés verlo" />
          </label>
        )}
        <label>
          <span className="label">Tema</span>
          <input name="category" className="field" placeholder="tecnología, fútbol…" />
        </label>
        <SubmitButton>Agregar canal</SubmitButton>
      </form>

      <ul className="space-y-3">
        {channels.map((c, i) => (
          <li key={c.id} className="panel flex flex-wrap items-center gap-4">
            <div className="flex flex-col gap-1">
              <form action={moveChannelAction}>
                <input type="hidden" name="id" value={c.id} />
                <input type="hidden" name="dir" value="up" />
                <button type="submit" disabled={i === 0} className="btn-ghost px-2 py-1" aria-label={`Subir ${c.title}`}>
                  ▲
                </button>
              </form>
              <form action={moveChannelAction}>
                <input type="hidden" name="id" value={c.id} />
                <input type="hidden" name="dir" value="down" />
                <button type="submit" disabled={i === channels.length - 1} className="btn-ghost px-2 py-1" aria-label={`Bajar ${c.title}`}>
                  ▼
                </button>
              </form>
            </div>
            {c.thumbnailUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={c.thumbnailUrl} alt="" className="h-12 w-12 rounded-full object-cover" />
            ) : (
              <span className="grid h-12 w-12 place-items-center rounded-full bg-surface-2 font-display font-bold" aria-hidden>
                {c.title.slice(0, 1)}
              </span>
            )}
            <div className="min-w-[180px] flex-1">
              <div className="font-semibold">
                {c.title}
                {c.isDemo && <span className="ml-2 rounded border border-dashed border-line px-1.5 text-xs font-normal text-muted">Ejemplo</span>}
              </div>
              <div className="text-xs text-muted">
                {c.isDemo ? (
                  "Se reemplaza cuando agregás tu primer canal real"
                ) : (
                  <a href={youtubeChannelUrl(c.channelId)} target="_blank" rel="noopener noreferrer" className="underline">
                    {c.handle ?? c.channelId}
                  </a>
                )}
                {c.lastSyncedAt && `, actualizado ${timeAgo(c.lastSyncedAt)}`}
              </div>
            </div>
            <form action={updateChannelAction} className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <input type="hidden" name="id" value={c.id} />
              <input name="category" defaultValue={c.category ?? ""} placeholder="Tema" className="field w-32 py-1.5" aria-label="Tema" />
              <Toggle name="showVideos" label="Videos" defaultChecked={c.showVideos} />
              <Toggle name="showLives" label="En vivo" defaultChecked={c.showLives} />
              <Toggle name="showUpcoming" label="Próximos" defaultChecked={c.showUpcoming} />
              <Toggle name="enabled" label="Activo" defaultChecked={c.enabled} />
              <SubmitButton variant="ghost">Guardar</SubmitButton>
            </form>
            <form action={deleteChannelAction}>
              <input type="hidden" name="id" value={c.id} />
              <SubmitButton variant="danger">Eliminar</SubmitButton>
            </form>
          </li>
        ))}
        {!channels.length && <li className="panel text-sm text-muted">Todavía no agregaste canales.</li>}
      </ul>
    </>
  );
}

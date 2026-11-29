import type { FeedItem } from "@/lib/feed/types";
import { StatusPill } from "./StatusPill";

const KIND_LABEL: Record<FeedItem["kind"], string> = {
  sport: "Deporte",
  youtube: "YouTube",
  series: "Serie",
  movie: "Película",
  tv: "TV",
};

/** Arte de reemplazo cuando no hay imagen: la tipografía hace de imagen, con el color de la plataforma. */
function Placeholder({ item, poster }: { item: FeedItem; poster: boolean }) {
  const color = item.platform?.color ?? "#3a4270";
  // Segundo tono derivado del título para que dos tarjetas de la misma plataforma no se vean iguales.
  let h = 0;
  for (const ch of item.title) h = (h * 31 + ch.charCodeAt(0)) % 360;
  const second = `hsl(${h} 55% 28%)`;
  const teams = item.kind === "sport" && item.title.includes(" vs ") ? item.title.split(" vs ") : null;
  return (
    <div
      className="absolute inset-0 flex flex-col justify-end p-4 text-white"
      style={{ background: `linear-gradient(155deg, ${color} 0%, ${second} 62%, #0e1226 100%)` }}
      aria-hidden
    >
      {teams ? (
        <div className="font-display text-xl font-extrabold leading-[1.05] tracking-tight sm:text-2xl">
          <div>{teams[0]}</div>
          <div className="my-0.5 text-sm font-medium opacity-70">vs</div>
          <div>{teams[1]}</div>
        </div>
      ) : (
        <div
          className={`font-display font-extrabold leading-[1.02] tracking-tight ${poster ? "text-2xl" : "line-clamp-3 text-xl"}`}
        >
          {item.title}
        </div>
      )}
    </div>
  );
}

export function Card({ item, layout }: { item: FeedItem; layout: "landscape" | "poster" }) {
  const poster = layout === "poster";
  const ctas = item.ctas ?? (item.cta ? [item.cta] : []);
  const channelNames = item.channelNames ?? [];
  const Wrapper = item.cta ? "a" : "div";
  const linkProps = item.cta
    ? { href: item.cta.url, target: "_blank", rel: "noopener noreferrer", "aria-label": `${item.cta.label}: ${item.title}` }
    : {};

  return (
    <article className={`group relative flex flex-col ${poster ? "w-[46vw] max-w-[200px] sm:w-[190px]" : "w-[82vw] max-w-[340px] sm:w-[320px]"} shrink-0`}>
      <Wrapper {...linkProps} className="relative block overflow-hidden rounded-xl bg-surface-2">
        <div className={poster ? "aspect-[2/3]" : "aspect-video"}>
          {item.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.imageUrl} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
          ) : (
            <Placeholder item={item} poster={poster} />
          )}
        </div>
        <div className="absolute left-2 top-2 flex flex-wrap gap-1.5">
          <StatusPill status={item.status} />
        </div>
        {item.score && (
          <div className="absolute bottom-2 right-2 rounded-md bg-black/75 px-2 py-1 font-display text-lg font-bold text-white tabular">
            {item.score}
          </div>
        )}
        {item.progress != null && (
          <div className="absolute inset-x-0 bottom-0 h-1 bg-black/40">
            <div className="h-full bg-live" style={{ width: `${Math.round(item.progress * 100)}%` }} />
          </div>
        )}
      </Wrapper>

      <div className="mt-2.5 flex flex-1 flex-col">
        <div className="flex items-center gap-2 text-xs text-muted">
          {item.platform && (
            <span className="inline-flex items-center gap-1.5 font-medium text-ink">
              <span className="h-2 w-2 rounded-full" style={{ background: item.platform.color }} aria-hidden />
              {item.platform.name}
            </span>
          )}
          <span>{item.category ?? KIND_LABEL[item.kind]}</span>
          {item.isDemo && (
            <span className="rounded border border-dashed border-line px-1.5 text-[11px]" title="Dato de ejemplo: configurá la integración real">
              Ejemplo
            </span>
          )}
        </div>
        <h3 className="mt-1 line-clamp-2 font-display text-[15px] font-semibold leading-snug text-ink">{item.title}</h3>
        {item.subtitle && <p className="line-clamp-1 text-sm text-muted">{item.subtitle}</p>}
        {item.description && !poster && <p className="mt-1 line-clamp-2 text-sm text-muted">{item.description}</p>}
        {item.meta && item.meta.length > 0 && !poster && (
          <p className="mt-1 text-xs text-muted tabular">{item.meta.join(", ")}</p>
        )}
        <div className="mt-auto pt-2.5">
          {ctas.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {ctas.map((c) => (
                <a
                  key={c.url + c.label}
                  href={c.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-sm font-semibold text-ink hover:border-accent hover:text-accent"
                >
                  {c.label}
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
                    <path d="M7 17 17 7M9 7h8v8" />
                  </svg>
                  <span className="sr-only">(se abre en una pestaña nueva)</span>
                </a>
              ))}
            </div>
          )}
          {channelNames.length > 0 && (
            <p className={`text-sm text-muted ${ctas.length ? "mt-1.5" : ""}`}>
              {ctas.length ? "También en " : "Por "}
              {channelNames.join(", ")}
            </p>
          )}
          {!ctas.length && !channelNames.length && <span className="text-sm text-muted">Sin enlace de transmisión confirmado</span>}
        </div>
      </div>
    </article>
  );
}

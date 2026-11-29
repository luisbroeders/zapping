"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { Feed, FeedItem, FeedKind, FeedSection } from "@/lib/feed/types";
import { Card } from "./Card";
import { TonightRuler } from "./TonightRuler";
import { TvGuide } from "./TvGuide";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

type Tab = "todo" | "deportes" | "youtube" | "series" | "peliculas" | "tv";
type StatusFilter = "todos" | "vivo" | "despues" | "nuevo";

const TABS: { id: Tab; label: string; kinds: FeedKind[] }[] = [
  { id: "todo", label: "Todo", kinds: ["sport", "youtube", "series", "movie", "tv"] },
  { id: "deportes", label: "Deportes", kinds: ["sport"] },
  { id: "youtube", label: "YouTube", kinds: ["youtube"] },
  { id: "series", label: "Series", kinds: ["series"] },
  { id: "peliculas", label: "Películas", kinds: ["movie"] },
  { id: "tv", label: "Canales de TV", kinds: ["tv"] },
];

const STATUS_MATCH: Record<StatusFilter, (i: FeedItem) => boolean> = {
  todos: () => true,
  vivo: (i) => i.status.code === "LIVE",
  despues: (i) => ["SOON", "TODAY", "UPCOMING", "EPISODE_TODAY", "NEXT"].includes(i.status.code),
  nuevo: (i) => ["NEW_EPISODE", "PREMIERE", "NEW_VIDEO", "AVAILABLE"].includes(i.status.code),
};

const RAIL_LIMIT = 12;

function Section({ section, expanded, onToggle }: { section: FeedSection; expanded: boolean; onToggle: () => void }) {
  const items = expanded ? section.items : section.items.slice(0, RAIL_LIMIT);
  const headingId = `sec-${section.id}`;
  return (
    <section aria-labelledby={headingId} className="mt-10 first:mt-0">
      <div className="mb-3 flex items-end justify-between gap-4">
        <div>
          <h2 id={headingId} className="flex items-center gap-2 font-display text-xl font-bold tracking-tight sm:text-2xl">
            {section.id === "live" && section.items.length > 0 && (
              <span className="h-2.5 w-2.5 animate-blink rounded-full bg-live" aria-hidden />
            )}
            {section.title}
            {section.items.length > 0 && <span className="text-base font-medium text-muted tabular">{section.items.length}</span>}
          </h2>
          {section.subtitle && <p className="text-sm text-muted">{section.subtitle}</p>}
        </div>
        {section.items.length > RAIL_LIMIT && (
          <button type="button" onClick={onToggle} className="shrink-0 text-sm font-semibold text-accent hover:underline" aria-expanded={expanded}>
            {expanded ? "Ver menos" : `Ver más (${section.items.length - RAIL_LIMIT})`}
          </button>
        )}
      </div>
      {section.items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line px-4 py-5 text-sm text-muted">{section.emptyText}</p>
      ) : (
        <div className={expanded ? "flex flex-wrap gap-x-4 gap-y-6" : "scroll-rail -mx-4 flex gap-4 overflow-x-auto px-4 pb-2"}>
          {items.map((it) => (
            <Card key={it.id} item={it} layout={section.layout} />
          ))}
        </div>
      )}
    </section>
  );
}

function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-xs text-muted">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)} className="field py-1.5">
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Landing({ feed, isAdmin }: { feed: Feed; isAdmin: boolean }) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("todo");
  const [q, setQ] = useState("");
  const [platform, setPlatform] = useState("");
  const [genre, setGenre] = useState("");
  const [sport, setSport] = useState("");
  const [channel, setChannel] = useState("");
  const [status, setStatus] = useState<StatusFilter>("todos");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [showFilters, setShowFilters] = useState(false);
  const [now, setNow] = useState(() => new Date(feed.generatedAt));
  const tz = feed.timezone;

  // Reloj y refresco periódico de datos (los datos vienen de la base; refrescar es barato).
  useEffect(() => {
    setNow(new Date());
    const clock = setInterval(() => setNow(new Date()), 30_000);
    const refresh = setInterval(() => router.refresh(), 120_000);
    return () => {
      clearInterval(clock);
      clearInterval(refresh);
    };
  }, [router]);

  const kinds = TABS.find((t) => t.id === tab)!.kinds;
  const query = q.trim().toLowerCase();

  const match = useMemo(
    () => (i: FeedItem) =>
      kinds.includes(i.kind) &&
      (!query || [i.title, i.subtitle, i.description, i.channel, i.category].some((s) => s?.toLowerCase().includes(query))) &&
      (!platform || i.platform?.slug === platform || Boolean(i.platforms?.some((fp) => fp.slug === platform))) &&
      (!genre || i.genres?.includes(genre)) &&
      (!sport || i.sport === sport) &&
      STATUS_MATCH[status](i),
    [kinds, query, platform, genre, sport, status],
  );

  const sections = feed.sections.map((s) => ({ ...s, items: s.items.filter(match) }));
  const visibleSections = sections.filter((s) => s.items.length > 0 || (tab === "todo" && !query && !platform && !genre && !sport && status === "todos"));

  const tvRows = feed.tv.filter(
    (r) =>
      kinds.includes("tv") &&
      (!channel || r.name === channel) &&
      (!query || [r.name, r.now?.title, r.next?.title].some((s) => s?.toLowerCase().includes(query))) &&
      (status === "todos" || status === "vivo" || status === "despues"),
  );
  const showTv = kinds.includes("tv") && !platform && !genre && !sport;

  const rulerItems = [...(feed.sections.find((s) => s.id === "live")?.items ?? []), ...(feed.sections.find((s) => s.id === "today")?.items ?? [])]
    .filter((i) => i.status.code !== "FINISHED" && i.status.code !== "POSTPONED")
    .filter(match);
  const liveCount = feed.sections.find((s) => s.id === "live")?.items.length ?? 0;
  const laterCount = (feed.sections.find((s) => s.id === "today")?.items ?? []).filter((i) => ["SOON", "TODAY"].includes(i.status.code)).length;

  const isTomorrow = feed.day === "manana";
  const rangeStart = isTomorrow ? new Date(new Date(feed.generatedAt).getTime()) : new Date(Math.floor(now.getTime() / 3600_000) * 3600_000 - 3600_000);
  const dayLabel = new Intl.DateTimeFormat("es-AR", { timeZone: tz, weekday: "long", day: "numeric", month: "long" }).format(
    isTomorrow ? new Date(now.getTime() + 86_400_000) : now,
  );
  const clock = new Intl.DateTimeFormat("es-AR", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
  // Fin del rango: medianoche local (aprox. con el offset actual) o 4 h desde el inicio, lo que sea mayor
  const localMidnight = (() => {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(isTomorrow ? new Date(now.getTime() + 86_400_000) : now);
    const g = (t: string) => Number(parts.find((p) => p.type === t)!.value);
    const elapsed = (g("hour") * 60 + g("minute")) * 60_000;
    const base = isTomorrow ? new Date(now.getTime() + 86_400_000) : now;
    return new Date(base.getTime() - elapsed + 86_400_000);
  })();
  const rStart = isTomorrow ? new Date(localMidnight.getTime() - 86_400_000) : rangeStart;
  const rangeEnd = new Date(Math.max(localMidnight.getTime(), rStart.getTime() + 4 * 3600_000));

  const activeFilters = [platform, genre, sport, channel].filter(Boolean).length + (status !== "todos" ? 1 : 0);
  const clearFilters = () => {
    setPlatform("");
    setGenre("");
    setSport("");
    setChannel("");
    setStatus("todos");
    setQ("");
  };

  return (
    <div className="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
      {/* Encabezado */}
      <header className="sticky top-0 z-30 -mx-4 border-b border-line bg-bg px-4 backdrop-blur sm:-mx-6 sm:px-6">
        <div className="flex h-16 items-center gap-3">
          <Link href="/" className="flex shrink-0 items-center gap-2" aria-label="Zapping, inicio">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-accent font-display text-lg font-extrabold text-accent-ink" aria-hidden>
              Z
            </span>
            <span className="hidden font-display text-lg font-extrabold tracking-tight sm:inline">Zapping</span>
          </Link>
          <div className="relative min-w-0 flex-1">
            <label htmlFor="buscar" className="sr-only">
              Buscar
            </label>
            <input
              id="buscar"
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar partido, serie, canal o video"
              className="field rounded-full pl-9"
            />
            <svg className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
          </div>
          <ThemeToggle />
          <Link href={isAdmin ? "/admin" : "/login"} className="btn-ghost hidden rounded-full sm:inline-flex">
            {isAdmin ? "Configurar" : "Ingresar"}
          </Link>
          <Link href={isAdmin ? "/admin" : "/login"} className="grid h-9 w-9 place-items-center rounded-full border border-line text-muted sm:hidden" aria-label="Configuración">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
            </svg>
          </Link>
        </div>
        {/* Filtro rápido */}
        <nav aria-label="Tipo de contenido" className="scroll-rail -mx-4 flex gap-1.5 overflow-x-auto px-4 pb-3">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              aria-pressed={tab === t.id}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-sm font-semibold transition-colors ${tab === t.id ? "bg-ink text-bg" : "text-muted hover:bg-surface-2 hover:text-ink"}`}
            >
              {t.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            aria-expanded={showFilters}
            className="ml-auto shrink-0 rounded-full border border-line px-3.5 py-1.5 text-sm font-semibold text-ink hover:bg-surface-2"
          >
            Filtros{activeFilters ? ` (${activeFilters})` : ""}
          </button>
        </nav>
        {showFilters && (
          <div className="grid grid-cols-2 gap-3 pb-4 sm:grid-cols-3 lg:grid-cols-6">
            <Select label="Plataforma" value={platform} onChange={setPlatform} options={[["", "Todas"], ...feed.filters.platforms.map((p) => [p.slug, p.name] as [string, string])]} />
            <Select label="Género" value={genre} onChange={setGenre} options={[["", "Todos"], ...feed.filters.genres.map((g) => [g, g] as [string, string])]} />
            <Select label="Deporte" value={sport} onChange={setSport} options={[["", "Todos"], ...feed.filters.sports.map((s) => [s, s] as [string, string])]} />
            <Select label="Canal" value={channel} onChange={setChannel} options={[["", "Todos"], ...feed.filters.channels.map((c) => [c, c] as [string, string])]} />
            <Select
              label="Estado"
              value={status}
              onChange={(v) => setStatus(v as StatusFilter)}
              options={[
                ["todos", "Todos"],
                ["vivo", "En vivo ahora"],
                ["despues", "Más tarde"],
                ["nuevo", "Nuevo o disponible"],
              ]}
            />
            <div className="flex flex-col gap-1 text-xs text-muted">
              Fecha
              <div className="flex gap-1">
                <Link href="/" className={`btn flex-1 border border-line ${!isTomorrow ? "bg-ink text-bg" : "bg-surface"}`} aria-current={!isTomorrow ? "page" : undefined}>
                  Hoy
                </Link>
                <Link href="/?dia=manana" className={`btn flex-1 border border-line ${isTomorrow ? "bg-ink text-bg" : "bg-surface"}`} aria-current={isTomorrow ? "page" : undefined}>
                  Mañana
                </Link>
              </div>
            </div>
            {activeFilters > 0 && (
              <button type="button" onClick={clearFilters} className="col-span-full justify-self-start text-sm font-semibold text-accent hover:underline">
                Limpiar filtros
              </button>
            )}
          </div>
        )}
      </header>

      {feed.hasDemo && (
        <div className="mt-4 rounded-xl border border-dashed border-line px-4 py-3 text-sm text-muted">
          Algunas secciones muestran <strong className="text-ink">datos de ejemplo</strong> porque su integración todavía no está configurada.{" "}
          <Link href="/admin" className="font-semibold text-accent hover:underline">
            Ver integraciones
          </Link>
        </div>
      )}

      {/* Hero: la regla de hoy */}
      {(tab === "todo" || tab === "deportes" || tab === "youtube") && (
        <section aria-labelledby="hoy" className="mt-6">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
            <h1 id="hoy" className="font-display text-[clamp(2rem,6vw,3.6rem)] font-extrabold leading-[0.95] tracking-[-0.03em]">
              {isTomorrow ? "¿Qué veo mañana?" : "¿Qué veo hoy?"}
            </h1>
            <p className="text-sm text-muted first-letter:uppercase tabular">
              {dayLabel}
              {!isTomorrow && (
                <>
                  , {clock} h. <span className="text-ink">{liveCount} en vivo</span> y <span className="text-ink">{laterCount} más tarde</span>.
                </>
              )}
            </p>
          </div>
          <TonightRuler items={rulerItems} now={now} rangeStart={rStart} rangeEnd={rangeEnd} tz={tz} showNow={!isTomorrow} />
        </section>
      )}

      <main className="mt-10">
        {visibleSections.map((s) => (
          <Section key={s.id} section={s} expanded={Boolean(expanded[s.id])} onToggle={() => setExpanded((e) => ({ ...e, [s.id]: !e[s.id] }))} />
        ))}

        {showTv && (
          <section aria-labelledby="sec-tv" className="mt-10">
            <div className="mb-3">
              <h2 id="sec-tv" className="font-display text-xl font-bold tracking-tight sm:text-2xl">
                Canales de TV
              </h2>
              <p className="text-sm text-muted">{isTomorrow ? "Primeros programas de mañana" : "Qué están pasando ahora y qué viene después"}</p>
            </div>
            <TvGuide rows={tvRows} tz={tz} />
          </section>
        )}

        {visibleSections.length === 0 && !showTv && (
          <div className="rounded-xl border border-dashed border-line px-4 py-10 text-center">
            <p className="font-medium">No encontramos nada con esos filtros.</p>
            <button type="button" onClick={clearFilters} className="mt-2 text-sm font-semibold text-accent hover:underline">
              Limpiar filtros
            </button>
          </div>
        )}

        <section className="mt-10 rounded-2xl border border-dashed border-line px-5 py-4 text-sm text-muted">
          <span className="font-semibold text-ink">Mi lista y Continuar viendo</span> llegan en una próxima versión.
        </section>
      </main>

      {/* Frescura de datos y atribuciones */}
      <footer className="mt-14 border-t border-line pt-6 text-xs text-muted">
        <h2 className="mb-2 text-sm font-semibold text-ink">Última actualización de cada fuente</h2>
        <ul className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-3">
          {feed.freshness.map((f) => (
            <li key={f.source} className="flex items-center gap-2" title={f.lastError ?? undefined}>
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${f.health === "OK" ? "bg-emerald-500" : f.health === "ERROR" ? "bg-live" : f.health === "DEMO" ? "bg-accent" : "bg-muted"}`}
                aria-hidden
              />
              <span className="text-ink">{f.label}</span>
              <span className="tabular">
                {f.lastSuccessAt
                  ? new Intl.DateTimeFormat("es-AR", { timeZone: tz, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(f.lastSuccessAt))
                  : "sin datos"}
                {f.health === "ERROR" && ", con error: se muestran datos guardados"}
                {f.health === "DEMO" && ", ejemplo"}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-6 max-w-3xl leading-relaxed">
          Zapping no reproduce contenido: cada botón abre el sitio oficial en una pestaña nueva. Este producto usa la API de TMDB pero no está avalado ni
          certificado por{" "}
          <a href="https://www.themoviedb.org" target="_blank" rel="noopener noreferrer" className="underline">
            TMDB
          </a>
          . Datos de disponibilidad de{" "}
          <a href="https://www.justwatch.com" target="_blank" rel="noopener noreferrer" className="underline">
            JustWatch
          </a>
          . Agenda deportiva de{" "}
          <a href="https://www.ole.com.ar/agenda-deportiva" target="_blank" rel="noopener noreferrer" className="underline">
            Olé
          </a>
          . Videos vía YouTube API Services. Región de catálogo: {feed.region}.
        </p>
      </footer>
    </div>
  );
}

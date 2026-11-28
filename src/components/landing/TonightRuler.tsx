"use client";

import type { FeedItem } from "@/lib/feed/types";

/**
 * La "regla de hoy": una línea de tiempo desde ahora hasta la medianoche con
 * todo lo que empieza en ese rango. Es la respuesta visual a
 * "¿qué tengo para ver ahora o más tarde?".
 */
const HOUR = 3600_000;
const LANE_H = 46;

function fmt(d: Date, tz: string) {
  return new Intl.DateTimeFormat("es-AR", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
}

export function TonightRuler({
  items,
  now,
  rangeStart,
  rangeEnd,
  tz,
  showNow,
}: {
  items: FeedItem[];
  now: Date;
  rangeStart: Date;
  rangeEnd: Date;
  tz: string;
  showNow: boolean;
}) {
  const span = rangeEnd.getTime() - rangeStart.getTime();
  const pos = (d: Date) => Math.min(100, Math.max(0, ((d.getTime() - rangeStart.getTime()) / span) * 100));

  // Asignación de carriles para que las etiquetas no se pisen (greedy).
  const sorted = [...items]
    .filter((i) => i.startsAt)
    .map((i) => ({ i, at: i.status.code === "LIVE" ? Math.max(new Date(i.startsAt!).getTime(), rangeStart.getTime()) : new Date(i.startsAt!).getTime() }))
    .filter((x) => x.at >= rangeStart.getTime() && x.at <= rangeEnd.getTime())
    .sort((a, b) => a.at - b.at);
  const laneEnds: number[] = [];
  const minGap = span * 0.16; // ancho aproximado de una etiqueta
  const placed = sorted.map((x) => {
    let lane = laneEnds.findIndex((end) => end <= x.at);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(0);
    }
    laneEnds[lane] = x.at + minGap;
    return { ...x, lane };
  });
  const lanes = Math.max(1, Math.min(laneEnds.length, 6));
  const visible = placed.filter((p) => p.lane < 6);

  const hours: Date[] = [];
  for (let t = Math.ceil(rangeStart.getTime() / HOUR) * HOUR; t <= rangeEnd.getTime(); t += HOUR) hours.push(new Date(t));
  const step = hours.length > 14 ? 3 : hours.length > 8 ? 2 : 1;

  if (!visible.length) {
    return (
      <p className="rounded-xl border border-dashed border-line px-4 py-6 text-sm text-muted">
        No hay eventos con horario en lo que queda del día. Abajo tenés videos, estrenos y la grilla de TV.
      </p>
    );
  }

  return (
    <div className="scroll-rail -mx-4 overflow-x-auto px-4 pb-2">
      <div className="relative min-w-[760px]" style={{ height: lanes * LANE_H + 34 }}>
        {/* Horas */}
        {hours.map((h, idx) => (
          <div key={h.toISOString()} className="absolute bottom-0 top-0" style={{ left: `${pos(h)}%` }} aria-hidden>
            <div className="h-full border-l border-line" style={{ borderLeftStyle: idx % step === 0 ? "solid" : "dotted" }} />
            {idx % step === 0 && (
              <span className="absolute bottom-0 left-1 text-xs text-muted tabular">{fmt(h, tz)}</span>
            )}
          </div>
        ))}

        {/* Ahora */}
        {showNow && (
          <div className="absolute bottom-5 top-0 z-10" style={{ left: `${pos(now)}%` }}>
            <div className="h-full w-0.5 bg-accent" />
            <span className="absolute -top-0.5 left-1.5 whitespace-nowrap rounded bg-accent px-1.5 text-[11px] font-bold text-accent-ink tabular">
              {fmt(now, tz)}
            </span>
          </div>
        )}

        {/* Eventos */}
        <ul>
          {visible.map(({ i, at, lane }) => {
            const live = i.status.code === "LIVE";
            const content = (
              <>
                <span className="block truncate text-[13px] font-semibold leading-tight text-ink">{i.title}</span>
                <span className="block truncate text-[11px] text-muted tabular">
                  {live ? "En vivo" : fmt(new Date(at), tz)}
                  {i.platform ? `, ${i.platform.name}` : ""}
                </span>
              </>
            );
            const cls = `absolute block w-[15%] min-w-[118px] rounded-md border border-line bg-surface px-2 py-1 hover:border-accent ${live ? "ring-1 ring-live" : ""}`;
            const style = { left: `min(${pos(new Date(at))}%, calc(100% - max(15%, 118px)))`, top: lane * LANE_H + 14, borderLeft: `3px solid ${live ? "var(--live)" : (i.platform?.color ?? "var(--muted)")}` };
            return (
              <li key={i.id}>
                {i.cta ? (
                  <a href={i.cta.url} target="_blank" rel="noopener noreferrer" className={cls} style={style} title={`${i.cta.label}: ${i.title}`}>
                    {content}
                  </a>
                ) : (
                  <div className={cls} style={style}>
                    {content}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

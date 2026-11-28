/**
 * Utilidades de fecha/hora. Todo se calcula en la zona horaria de la app
 * (por defecto America/Argentina/Buenos_Aires), sin depender del huso del servidor.
 */
export const DEFAULT_TZ = "America/Argentina/Buenos_Aires";

function parts(date: Date, tz: string) {
  const f = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const o: Record<string, string> = {};
  for (const p of f.formatToParts(date)) o[p.type] = p.value;
  return {
    year: +o.year,
    month: +o.month,
    day: +o.day,
    hour: +o.hour,
    minute: +o.minute,
    second: +o.second,
  };
}

/** Offset (ms) de la zona respecto de UTC en un instante dado. */
function tzOffsetMs(date: Date, tz: string) {
  const p = parts(date, tz);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** Convierte una fecha/hora "de pared" en la zona `tz` a un instante UTC. */
export function zonedTimeToUtc(
  y: number,
  m: number,
  d: number,
  hh = 0,
  mm = 0,
  tz = DEFAULT_TZ,
): Date {
  const guess = new Date(Date.UTC(y, m - 1, d, hh, mm));
  const offset = tzOffsetMs(guess, tz);
  const result = new Date(guess.getTime() - offset);
  // Ajuste por si el offset cambió entre la estimación y el resultado (DST)
  const offset2 = tzOffsetMs(result, tz);
  return offset2 === offset ? result : new Date(guess.getTime() - offset2);
}

/** "YYYY-MM-DD" del día en la zona dada. */
export function dateKey(date: Date, tz = DEFAULT_TZ) {
  const p = parts(date, tz);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/** Inicio y fin (UTC) del día local que contiene `date`, desplazado `offsetDays`. */
export function dayRange(date: Date, tz = DEFAULT_TZ, offsetDays = 0) {
  const p = parts(date, tz);
  const start = zonedTimeToUtc(p.year, p.month, p.day + offsetDays, 0, 0, tz);
  const end = zonedTimeToUtc(p.year, p.month, p.day + offsetDays + 1, 0, 0, tz);
  return { start, end };
}

export function formatTime(date: Date, tz = DEFAULT_TZ) {
  return new Intl.DateTimeFormat("es-AR", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(
    date,
  );
}

export function formatDate(date: Date, tz = DEFAULT_TZ) {
  return new Intl.DateTimeFormat("es-AR", { timeZone: tz, day: "numeric", month: "short" }).format(date);
}

export function formatDateTime(date: Date, tz = DEFAULT_TZ) {
  return new Intl.DateTimeFormat("es-AR", {
    timeZone: tz,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

/** "hoy 21:00", "mañana 13:30", "vie 22 nov 18:00" */
export function friendlyWhen(date: Date, now: Date, tz = DEFAULT_TZ) {
  const k = dateKey(date, tz);
  if (k === dateKey(now, tz)) return `hoy ${formatTime(date, tz)}`;
  if (k === dateKey(new Date(now.getTime() + 86_400_000), tz)) return `mañana ${formatTime(date, tz)}`;
  if (k === dateKey(new Date(now.getTime() - 86_400_000), tz)) return `ayer ${formatTime(date, tz)}`;
  return formatDateTime(date, tz);
}

/** "hace 5 min", "hace 3 h", "hace 2 días" */
export function timeAgo(date: Date, now = new Date()) {
  const s = Math.round((now.getTime() - date.getTime()) / 1000);
  if (s < 60) return "recién";
  const m = Math.round(s / 60);
  if (m < 60) return `hace ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? "hace 1 día" : `hace ${d} días`;
}

export function minutesBetween(a: Date, b: Date) {
  return Math.round((b.getTime() - a.getTime()) / 60_000);
}

export function formatDuration(sec?: number | null) {
  if (!sec || sec <= 0) return null;
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}

/** Duración ISO 8601 de YouTube ("PT1H2M3S") a segundos. */
export function parseIsoDuration(iso?: string | null): number | null {
  if (!iso) return null;
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(iso);
  if (!m) return null;
  const [, d, h, mi, s] = m.map((x) => (x ? Number(x) : 0));
  return d * 86400 + h * 3600 + mi * 60 + s;
}

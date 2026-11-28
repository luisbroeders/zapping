import { z } from "zod";
import { zonedTimeToUtc, DEFAULT_TZ } from "@/lib/time";

/**
 * Grilla de TV manual. No hay una API pública y estable con la programación
 * de los canales argentinos, así que la grilla se carga desde el backoffice
 * en CSV o JSON. La estructura queda lista para enchufar una fuente real
 * (p. ej. un feed XMLTV) implementando `TvScheduleProvider`.
 *
 * CSV (una fila por programa, hora local de Argentina):
 *   fecha,inicio,fin,titulo,categoria,descripcion
 *   2026-11-20,13:00,14:30,Noticiero del mediodía,Noticias,Resumen de la mañana
 *
 * JSON:
 *   [{ "fecha": "2026-11-20", "inicio": "13:00", "fin": "14:30",
 *      "titulo": "Noticiero del mediodía", "categoria": "Noticias", "descripcion": "…" }]
 *
 * Si `fin` es menor que `inicio`, se asume que termina al día siguiente.
 */
export interface TvScheduleProvider {
  id: string;
  fetchDay(channelSlug: string, dateKey: string): Promise<ParsedProgram[]>;
}

export interface ParsedProgram {
  title: string;
  category: string | null;
  description: string | null;
  startsAt: Date;
  endsAt: Date;
}

const rowSchema = z.object({
  fecha: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, "fecha debe ser AAAA-MM-DD válida"),
  inicio: z.string().regex(/^([01]?\d|2[0-3]):[0-5]\d$/, "inicio debe ser HH:MM (00:00 a 23:59)"),
  fin: z.string().regex(/^([01]?\d|2[0-3]):[0-5]\d$/, "fin debe ser HH:MM (00:00 a 23:59)"),
  titulo: z.string().trim().min(1, "falta título").max(200),
  categoria: z.string().trim().max(60).optional().nullable(),
  descripcion: z.string().trim().max(500).optional().nullable(),
});

type Row = z.infer<typeof rowSchema>;

function toProgram(r: Row, tz: string): ParsedProgram {
  const [y, m, d] = r.fecha.split("-").map(Number);
  const [sh, sm] = r.inicio.split(":").map(Number);
  const [eh, em] = r.fin.split(":").map(Number);
  const startsAt = zonedTimeToUtc(y, m, d, sh, sm, tz);
  const endDay = eh * 60 + em <= sh * 60 + sm ? d + 1 : d;
  const endsAt = zonedTimeToUtc(y, m, endDay, eh, em, tz);
  return { title: r.titulo, category: r.categoria || null, description: r.descripcion || null, startsAt, endsAt };
}

/** Parser de CSV simple con soporte de comillas dobles. */
function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQ) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') inQ = false;
      else cur += c;
    } else if (c === '"') inQ = true;
    else if (c === ",") {
      out.push(cur);
      cur = "";
    } else cur += c;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

export interface ImportResult {
  programs: ParsedProgram[];
  errors: string[];
}

export function parseSchedule(input: string, tz = DEFAULT_TZ): ImportResult {
  const text = input.trim();
  if (!text) return { programs: [], errors: ["El contenido está vacío"] };
  const errors: string[] = [];
  let rows: unknown[] = [];

  if (text.startsWith("[")) {
    try {
      rows = JSON.parse(text);
    } catch (e) {
      return { programs: [], errors: [`JSON inválido: ${(e as Error).message}`] };
    }
  } else {
    const lines = text.split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith("#"));
    const header = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
    const hasHeader = header.includes("titulo") || header.includes("fecha");
    const cols = hasHeader ? header : ["fecha", "inicio", "fin", "titulo", "categoria", "descripcion"];
    rows = (hasHeader ? lines.slice(1) : lines).map((l) => {
      const v = parseCsvLine(l);
      return Object.fromEntries(cols.map((c, i) => [c, v[i] ?? ""]));
    });
  }

  if (rows.length > 500) return { programs: [], errors: ["Máximo 500 programas por importación"] };

  const programs: ParsedProgram[] = [];
  rows.forEach((r, i) => {
    const parsed = rowSchema.safeParse(r);
    if (!parsed.success) {
      errors.push(`Fila ${i + 1}: ${parsed.error.issues.map((x) => x.message).join(", ")}`);
      return;
    }
    programs.push(toProgram(parsed.data, tz));
  });
  return { programs, errors };
}

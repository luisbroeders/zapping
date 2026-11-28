import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { runSync } from "@/lib/sync";
import { SOURCES, type SourceId } from "@/lib/integrations/status";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Disparador de sincronización para cron externo (Vercel Cron, GitHub Actions, cron del sistema).
 *   GET /api/cron/sync?source=sports
 *   Authorization: Bearer <CRON_SECRET>
 * Vercel Cron envía ese header automáticamente si CRON_SECRET está definido.
 */
function authorized(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return got.length === expected.length && timingSafeEqual(got, expected);
}

export async function GET(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const source = new URL(req.url).searchParams.get("source") ?? "all";
  if (source !== "all" && !SOURCES.includes(source as SourceId)) {
    return NextResponse.json({ error: `Fuente inválida. Opciones: all, ${SOURCES.join(", ")}` }, { status: 400 });
  }
  const results = await runSync(source as SourceId | "all");
  return NextResponse.json({ ok: true, results });
}

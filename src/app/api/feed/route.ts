import { NextResponse } from "next/server";
import { buildFeed } from "@/lib/feed/build";

export const dynamic = "force-dynamic";

/** Feed en JSON (para una futura app móvil o widgets). */
export async function GET(req: Request) {
  const day = new URL(req.url).searchParams.get("dia") === "manana" ? "manana" : "hoy";
  const feed = await buildFeed({ day });
  return NextResponse.json(feed, { headers: { "Cache-Control": "private, max-age=30" } });
}

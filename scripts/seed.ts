/**
 * Seed: crea el usuario admin, plataformas, deportes, canales de TV,
 * preferencias iniciales y genera datos de ejemplo.
 *   npm run db:seed
 */
import "dotenv/config";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { db, pool } from "@/db";
import {
  followedSports,
  platforms,
  preferences,
  sports,
  subscriptions,
  tvChannels,
  userSports,
  users,
} from "@/db/schema";
import { DEFAULT_FOLLOWED_SPORTS, DEFAULT_FOLLOWS, DEFAULT_PREFERENCES, DEFAULT_SUBSCRIPTIONS, PLATFORMS, SPORTS, TV_CHANNELS } from "@/lib/demo/catalog";
import { runSync } from "@/lib/sync";

async function main() {
  const email = (process.env.ADMIN_EMAIL ?? "").toLowerCase().trim();
  const password = process.env.ADMIN_PASSWORD ?? "";
  if (!email || password.length < 8) throw new Error("Definí ADMIN_EMAIL y ADMIN_PASSWORD (mín. 8 caracteres) en .env");

  // Usuario
  let [user] = await db.select().from(users).where(eq(users.email, email));
  if (!user) {
    [user] = await db
      .insert(users)
      .values({ email, name: "Admin", passwordHash: await bcrypt.hash(password, 12), region: process.env.DEFAULT_REGION ?? "AR" })
      .returning();
    console.log(`✔ Usuario admin creado: ${email}`);
  } else console.log(`• Usuario admin existente: ${email}`);

  // Plataformas
  for (const p of PLATFORMS) {
    await db.insert(platforms).values({ ...p }).onConflictDoNothing({ target: platforms.slug });
  }
  const plat = Object.fromEntries((await db.select().from(platforms)).map((p) => [p.slug, p.id]));
  for (const slug of DEFAULT_SUBSCRIPTIONS) {
    if (plat[slug]) await db.insert(subscriptions).values({ userId: user.id, platformId: plat[slug] }).onConflictDoNothing();
  }
  console.log(`✔ ${PLATFORMS.length} plataformas`);

  // Deportes
  for (const s of SPORTS) await db.insert(sports).values({ ...s }).onConflictDoNothing({ target: sports.slug });
  const sp = Object.fromEntries((await db.select().from(sports)).map((s) => [s.slug, s.id]));
  for (const slug of DEFAULT_FOLLOWED_SPORTS) await db.insert(userSports).values({ userId: user.id, sportId: sp[slug] }).onConflictDoNothing();
  for (const f of DEFAULT_FOLLOWS) {
    await db
      .insert(followedSports)
      .values({ userId: user.id, sportId: sp[f.sport], type: f.type, name: f.name, externalProvider: "THESPORTSDB", preferredPlatformId: plat[f.platform] ?? null, reminderMinutes: 15 })
      .onConflictDoNothing();
  }
  console.log(`✔ ${SPORTS.length} deportes, ${DEFAULT_FOLLOWS.length} seguimientos`);

  // Canales de TV
  for (const c of TV_CHANNELS) await db.insert(tvChannels).values({ ...c }).onConflictDoNothing({ target: tvChannels.slug });
  console.log(`✔ ${TV_CHANNELS.length} canales de TV`);

  // Preferencias
  await db.insert(preferences).values({ userId: user.id, ...DEFAULT_PREFERENCES }).onConflictDoNothing();

  // Primera sincronización (usa datos de ejemplo donde no haya credenciales)
  const res = await runSync("all");
  for (const [k, v] of Object.entries(res)) console.log(`  · ${k}: ${v.health} (${v.items})${v.error ? ` — ${v.error}` : ""}`);
  console.log("✔ Listo. Levantá la app con `npm run dev`.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => pool.end());

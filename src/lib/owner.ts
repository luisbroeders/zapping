import "server-only";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";

/**
 * La app es personal: la landing se arma con las preferencias del primer
 * usuario administrador. El modelo ya soporta múltiples usuarios para
 * una futura versión multi-perfil.
 */
export async function getOwner() {
  const [u] = await db.select().from(users).orderBy(asc(users.createdAt)).limit(1);
  return u ?? null;
}

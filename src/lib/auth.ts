import "server-only";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { users } from "@/db/schema";
import { SESSION_COOKIE, SESSION_DAYS, signSession, verifySession } from "./session-token";

/**
 * Autenticación con email y contraseña (bcrypt) y sesión en cookie httpOnly
 * firmada (JWT HS256). El login con Google queda planificado como iteración:
 * se puede sumar con Auth.js sin cambiar el modelo de usuarios.
 */

// Límite simple de intentos por email (en memoria del proceso).
const attempts = new Map<string, { count: number; until: number }>();
const MAX_ATTEMPTS = 5;
const LOCK_MS = 10 * 60_000;

export async function login(emailRaw: string, password: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const email = emailRaw.trim().toLowerCase();
  const a = attempts.get(email);
  if (a && a.count >= MAX_ATTEMPTS && a.until > Date.now()) {
    return { ok: false, error: "Demasiados intentos. Probá de nuevo en unos minutos." };
  }
  const [user] = await db.select().from(users).where(eq(users.email, email));
  // Comparar siempre, aunque no exista el usuario, para no revelar cuáles existen por tiempo de respuesta.
  const valid = await bcrypt.compare(password, user?.passwordHash ?? "$2b$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinva");
  if (!user || !valid) {
    const count = (a && a.until > Date.now() ? a.count : 0) + 1;
    attempts.set(email, { count, until: Date.now() + LOCK_MS });
    return { ok: false, error: "Email o contraseña incorrectos." };
  }
  attempts.delete(email);
  const token = await signSession({ sub: user.id, email: user.email, role: user.role });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 86400,
  });
  return { ok: true };
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
}

export async function getSession() {
  return verifySession((await cookies()).get(SESSION_COOKIE)?.value);
}

/** Para server actions y páginas del backoffice: corta si no hay sesión de admin. */
export async function requireAdmin() {
  const s = await getSession();
  if (!s || s.role !== "ADMIN") redirect("/login");
  return s;
}

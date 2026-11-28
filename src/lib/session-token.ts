import { SignJWT, jwtVerify } from "jose";

/** Firma/verificación del token de sesión. Compatible con Edge (middleware). */
export const SESSION_COOKIE = "zapping_session";
export const SESSION_DAYS = 14;

function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error("AUTH_SECRET no configurado (mín. 32 caracteres)");
  return new TextEncoder().encode(s);
}

export interface SessionPayload {
  sub: string;
  email: string;
  role: "ADMIN" | "VIEWER";
}

export async function signSession(p: SessionPayload) {
  return new SignJWT({ email: p.email, role: p.role })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(p.sub)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(secret());
}

export async function verifySession(token: string | undefined): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    if (!payload.sub) return null;
    return { sub: payload.sub, email: String(payload.email), role: payload.role === "VIEWER" ? "VIEWER" : "ADMIN" };
  } catch {
    return null;
  }
}

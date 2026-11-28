/**
 * Crea o actualiza la contraseña de un usuario admin.
 *   npm run create-admin -- email@dominio.com "contraseña-segura"
 */
import "dotenv/config";
import bcrypt from "bcryptjs";
import { db, pool } from "@/db";
import { users } from "@/db/schema";

const [email, password] = process.argv.slice(2);
if (!email || !password || password.length < 8) {
  console.error('Uso: npm run create-admin -- email@dominio.com "contraseña (mín. 8)"');
  process.exit(1);
}
(async () => {
  const passwordHash = await bcrypt.hash(password, 12);
  await db
    .insert(users)
    .values({ email: email.toLowerCase(), passwordHash, role: "ADMIN" })
    .onConflictDoUpdate({ target: users.email, set: { passwordHash } });
  console.log(`✔ Admin listo: ${email}`);
})()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => pool.end());

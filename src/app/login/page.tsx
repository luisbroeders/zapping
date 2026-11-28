import { redirect } from "next/navigation";
import Link from "next/link";
import { login, getSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

function safeNext(n?: string) {
  return n && n.startsWith("/") && !n.startsWith("//") ? n : "/admin";
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  if (await getSession()) redirect(safeNext(next));

  async function doLogin(formData: FormData) {
    "use server";
    const email = String(formData.get("email") ?? "");
    const password = String(formData.get("password") ?? "");
    const dest = safeNext(String(formData.get("next") ?? ""));
    const res = await login(email, password);
    if (!res.ok) redirect(`/login?error=${encodeURIComponent(res.error)}&next=${encodeURIComponent(dest)}`);
    redirect(dest);
  }

  return (
    <main className="grid min-h-screen place-items-center px-4">
      <form action={doLogin} className="panel w-full max-w-sm">
        <Link href="/" className="mb-6 flex items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-accent font-display text-lg font-extrabold text-accent-ink">Z</span>
          <span className="font-display text-lg font-extrabold">Zapping</span>
        </Link>
        <h1 className="font-display text-2xl font-bold">Ingresá a la configuración</h1>
        <p className="mt-1 text-sm text-muted">Plataformas, gustos, deportes, canales y estado de las integraciones.</p>
        {error && (
          <p role="alert" className="mt-4 rounded-lg border border-live px-3 py-2 text-sm text-live">
            {error}
          </p>
        )}
        <input type="hidden" name="next" value={next ?? "/admin"} />
        <label className="label mt-5" htmlFor="email">
          Email
        </label>
        <input id="email" name="email" type="email" autoComplete="email" required className="field" />
        <label className="label mt-3" htmlFor="password">
          Contraseña
        </label>
        <input id="password" name="password" type="password" autoComplete="current-password" required minLength={8} className="field" />
        <button type="submit" className="btn-primary mt-6 w-full">
          Ingresar
        </button>
      </form>
    </main>
  );
}

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { interests, preferences } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { GENRES, LANGUAGES } from "@/lib/genres";
import { Flash, PageHeader, SubmitButton, type SP } from "@/components/admin/ui";
import { addInterestAction, deleteInterestAction, updatePreferencesAction } from "../actions";

const INTEREST: Record<string, string> = { ACTOR: "Actor o actriz", DIRECTOR: "Director/a", FRANCHISE: "Franquicia", TOPIC: "Tema" };
const WEIGHTS: [keyof typeof preferences.$inferSelect, string, string][] = [
  ["weightNewReleases", "Estrenos", "Cuánto pesan los títulos recién llegados"],
  ["weightTrending", "Tendencias", "Lo que más se está viendo hoy"],
  ["weightRecommendations", "Mis géneros", "Coincidencia con tus géneros favoritos"],
  ["weightAlreadyWatched", "Contenido ya visto", "Se usará cuando exista el historial"],
];

export default async function PreferenciasPage({ searchParams }: { searchParams: SP }) {
  const s = await requireAdmin();
  const [pref] = await db.select().from(preferences).where(eq(preferences.userId, s.sub));
  const myInterests = await db.select().from(interests).where(eq(interests.userId, s.sub));
  const fav = new Set(pref?.favoriteGenres ?? []);
  const exc = new Set(pref?.excludedGenres ?? []);
  const langs = new Set(pref?.languages ?? []);

  return (
    <>
      <PageHeader title="Gustos">Con esto se ordenan las recomendaciones. Los géneros excluidos no aparecen nunca.</PageHeader>
      <Flash searchParams={searchParams} />

      <form action={updatePreferencesAction} className="space-y-6">
        <section className="panel">
          <h2 className="font-display text-lg font-bold">Géneros</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[420px] text-sm">
              <thead className="text-left text-xs text-muted">
                <tr>
                  <th className="py-2 font-medium">Género</th>
                  <th className="py-2 text-center font-medium">Me gusta</th>
                  <th className="py-2 text-center font-medium">Excluir</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {Object.entries(GENRES).map(([k, label]) => (
                  <tr key={k}>
                    <td className="py-2">{label}</td>
                    <td className="py-2 text-center">
                      <input type="checkbox" name="favoriteGenres" value={k} defaultChecked={fav.has(k)} aria-label={`Me gusta ${label}`} className="h-4 w-4 accent-[var(--accent)]" />
                    </td>
                    <td className="py-2 text-center">
                      <input type="checkbox" name="excludedGenres" value={k} defaultChecked={exc.has(k)} aria-label={`Excluir ${label}`} className="h-4 w-4 accent-[var(--live)]" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel">
          <h2 className="font-display text-lg font-bold">Idiomas preferidos</h2>
          <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
            {Object.entries(LANGUAGES).map(([k, label]) => (
              <label key={k} className="inline-flex items-center gap-2 text-sm">
                <input type="checkbox" name="languages" value={k} defaultChecked={langs.has(k)} className="h-4 w-4 accent-[var(--accent)]" />
                {label}
              </label>
            ))}
          </div>
        </section>

        <section className="panel">
          <h2 className="font-display text-lg font-bold">Prioridades</h2>
          <div className="mt-4 grid gap-5 sm:grid-cols-2">
            {WEIGHTS.map(([key, label, help]) => (
              <label key={key} className="block">
                <span className="label">{label}</span>
                <input type="range" name={key} min={0} max={10} defaultValue={Number(pref?.[key] ?? 5)} className="w-full accent-[var(--accent)]" />
                <span className="text-xs text-muted">{help}</span>
              </label>
            ))}
          </div>
        </section>
        <SubmitButton>Guardar gustos</SubmitButton>
      </form>

      <section className="panel mt-8">
        <h2 className="font-display text-lg font-bold">Actores, directores, franquicias y temas</h2>
        <p className="text-sm text-muted">Los títulos que los mencionan suben en las recomendaciones.</p>
        <ul className="mt-4 flex flex-wrap gap-2">
          {myInterests.map((i) => (
            <li key={i.id}>
              <form action={deleteInterestAction} className="inline-flex items-center gap-2 rounded-full border border-line py-1 pl-3 pr-1 text-sm">
                <input type="hidden" name="id" value={i.id} />
                <span>
                  {i.name} <span className="text-muted">({INTEREST[i.type]})</span>
                </span>
                <button type="submit" className="grid h-6 w-6 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-live" aria-label={`Quitar ${i.name}`}>
                  ×
                </button>
              </form>
            </li>
          ))}
          {!myInterests.length && <li className="text-sm text-muted">Todavía no agregaste ninguno.</li>}
        </ul>
        <form action={addInterestAction} className="mt-4 flex flex-wrap items-end gap-3">
          <label>
            <span className="label">Tipo</span>
            <select name="type" className="field">
              {Object.entries(INTEREST).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label className="min-w-[220px] flex-1">
            <span className="label">Nombre</span>
            <input name="name" required className="field" placeholder="Ricardo Darín, Star Wars, espacio…" />
          </label>
          <SubmitButton variant="ghost">Agregar</SubmitButton>
        </form>
      </section>
    </>
  );
}

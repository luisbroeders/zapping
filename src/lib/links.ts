/**
 * Enlaces externos. Regla del producto: todo botón abre el destino OFICIAL
 * en una pestaña nueva; nunca se reproduce contenido dentro de la landing.
 */

/** Devuelve la URL solo si es http(s) válida; si no, null. Evita javascript:, data:, etc. */
export function safeExternalUrl(raw?: string | null): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return u.toString();
  } catch {
    return null;
  }
}

/** Arma la URL de búsqueda oficial de una plataforma a partir de su plantilla con {q}. */
export function platformSearchUrl(template: string | null | undefined, query: string): string | null {
  if (!template || !template.includes("{q}")) return null;
  return safeExternalUrl(template.replace("{q}", encodeURIComponent(query)));
}

export function youtubeVideoUrl(videoId: string) {
  return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
}

export function youtubeChannelUrl(channelId: string) {
  return `https://www.youtube.com/channel/${encodeURIComponent(channelId)}`;
}

/** Atributos estándar para enlaces salientes. */
export const EXTERNAL_LINK_PROPS = { target: "_blank", rel: "noopener noreferrer" } as const;

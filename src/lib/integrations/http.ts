import "server-only";

export type IntegrationErrorKind = "AUTH" | "RATE_LIMIT" | "NOT_FOUND" | "HTTP" | "NETWORK" | "TIMEOUT" | "PARSE" | "CONFIG";

export class IntegrationError extends Error {
  constructor(
    public source: string,
    public kind: IntegrationErrorKind,
    message: string,
    public status?: number,
  ) {
    super(`[${source}] ${message}`);
    this.name = "IntegrationError";
  }
}

const SECRET_PARAMS = ["key", "api_key", "apikey", "token", "access_token"];

/** Oculta credenciales en URLs antes de loguearlas o guardarlas como error. */
export function redactUrl(url: string) {
  try {
    const u = new URL(url);
    for (const p of SECRET_PARAMS) if (u.searchParams.has(p)) u.searchParams.set(p, "***");
    // TheSportsDB pone la clave en el path: /api/v1/json/{key}/...
    u.pathname = u.pathname.replace(/(\/api\/v1\/json\/)[^/]+/, "$1***");
    return u.toString();
  } catch {
    return "<url inválida>";
  }
}

interface FetchOptions {
  source: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
  /** "json" (default) o "text" */
  as?: "json" | "text";
}

/**
 * fetch con timeout, clasificación de errores y sin filtrar credenciales en los mensajes.
 * Se usa `cache: "no-store"` porque el cacheo lo maneja nuestra capa (src/lib/cache.ts).
 */
export async function fetchExternal<T = unknown>(url: string, opts: FetchOptions): Promise<T> {
  const { source, headers, timeoutMs = 10_000, as = "json" } = opts;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { Accept: as === "json" ? "application/json" : "*/*", ...headers },
      signal: ctrl.signal,
      cache: "no-store",
    });
  } catch (err) {
    clearTimeout(timer);
    if ((err as Error).name === "AbortError") {
      throw new IntegrationError(source, "TIMEOUT", `Timeout después de ${timeoutMs} ms (${redactUrl(url)})`);
    }
    throw new IntegrationError(source, "NETWORK", `Error de red: ${(err as Error).message} (${redactUrl(url)})`);
  }
  clearTimeout(timer);

  if (!res.ok) {
    const kind: IntegrationErrorKind =
      res.status === 401 || res.status === 403
        ? "AUTH"
        : res.status === 429
          ? "RATE_LIMIT"
          : res.status === 404
            ? "NOT_FOUND"
            : "HTTP";
    let detail = "";
    try {
      detail = (await res.text()).slice(0, 300);
    } catch {
      /* ignore */
    }
    throw new IntegrationError(source, kind, `HTTP ${res.status} en ${redactUrl(url)} ${detail}`.trim(), res.status);
  }

  try {
    return (as === "json" ? await res.json() : await res.text()) as T;
  } catch (err) {
    throw new IntegrationError(source, "PARSE", `Respuesta inválida: ${(err as Error).message}`);
  }
}

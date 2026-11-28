# Arquitectura de Zapping

## 1. Visión general

```
                 ┌──────────────── Next.js 15 (App Router, TypeScript) ────────────────┐
 Navegador ───▶  │  Landing (/)          Backoffice (/admin)        API                 │
                 │  server component     server components +        /api/feed           │
                 │  + cliente de filtros  server actions (zod)      /api/cron/sync      │
                 │         │                       │                /api/health         │
                 │         ▼                       ▼                      │             │
                 │   lib/feed/build.ts       lib/sync (jobs) ◀────────────┘             │
                 │   (solo lee la base)             │                                   │
                 │                                  ▼                                   │
                 │                     lib/integrations/*  ──▶ YouTube · TMDB ·         │
                 │                     lib/cache.ts (TTL +     JustWatch · TheSportsDB  │
                 │                     stale-if-error)                                  │
                 └──────────────────────────────┬──────────────────────────────────────┘
                                                ▼
                                    PostgreSQL (Drizzle ORM)
```

**Principio central:** la landing nunca llama a APIs externas. Los *jobs* de sincronización leen las APIs, normalizan y guardan en la base; la landing solo lee la base. Si una API se cae, la página sigue funcionando con lo último guardado y el footer muestra cuándo se actualizó cada fuente.

### Stack y decisiones

| Capa | Elección | Por qué |
|---|---|---|
| Frontend + backend | Next.js 15 App Router + TypeScript | Un solo proyecto, server components para leer la base sin API intermedia, server actions para el backoffice |
| Estilo | Tailwind CSS 3, variables CSS para tema claro/oscuro | Rápido de iterar; el tema vive en `globals.css` |
| Base de datos | PostgreSQL | Arrays para géneros, `timestamptz`, JSONB para caché |
| ORM | **Drizzle** (alternativa a Prisma) | TypeScript puro, sin binarios de motor ni paso de codegen, cold starts más chicos en serverless, migraciones SQL legibles. El esquema es equivalente al que se haría en Prisma y portarlo es directo si se prefiere |
| Auth | Email + contraseña (bcrypt) y JWT HS256 en cookie httpOnly | Sin dependencias pesadas; Google se suma con Auth.js en una iteración |
| Caché | Tabla `api_cache` (PostgreSQL) + memoria por proceso | Sin infraestructura extra; Redis es un reemplazo directo si crece |
| Tareas programadas | `/api/cron/sync` (Vercel Cron o cron externo) o `npm run worker` | Funciona en serverless y en self-hosting |
| Tipografías | Bricolage Grotesque + Instrument Sans vía Fontsource | Autohospedadas, sin llamadas a Google Fonts |

## 2. Estructura de carpetas

```
zapping/
├── drizzle/                     Migraciones SQL generadas
├── docs/                        Esta documentación
├── scripts/
│   ├── seed.ts                  Datos iniciales + primera sync
│   ├── sync.ts                  Sync manual por terminal
│   ├── worker.ts                Scheduler para self-hosting
│   └── create-admin.ts
├── src/
│   ├── app/
│   │   ├── page.tsx             Landing (server) → components/landing/Landing.tsx
│   │   ├── login/page.tsx
│   │   ├── admin/               Backoffice: layout, nav, actions.ts y una carpeta por sección
│   │   └── api/                 feed, cron/sync, health
│   ├── components/
│   │   ├── landing/             Landing, Card, TonightRuler, TvGuide, StatusPill
│   │   ├── admin/ui.tsx         Flash, PageHeader, Toggle, SubmitButton
│   │   └── ui/ThemeToggle.tsx
│   ├── db/
│   │   ├── schema.ts            Modelo de datos completo
│   │   └── index.ts             Pool de conexiones
│   ├── lib/
│   │   ├── env.ts               Validación de variables (zod), solo servidor
│   │   ├── auth.ts, session-token.ts
│   │   ├── cache.ts             TTL + stale-if-error
│   │   ├── time.ts              Zona horaria de Argentina sin depender del servidor
│   │   ├── genres.ts            Géneros normalizados + mapa de IDs de TMDB
│   │   ├── links.ts             Enlaces externos seguros
│   │   ├── feed/                build.ts (arma secciones y ranking) y types.ts
│   │   ├── sync/index.ts        Jobs por fuente
│   │   ├── demo/                Catálogo base y generador de datos de ejemplo
│   │   └── integrations/
│   │       ├── http.ts          fetch con timeout, clasificación de errores y URLs sin credenciales
│   │       ├── youtube.ts, tmdb.ts, justwatch.ts
│   │       ├── sports/          types.ts (contrato), thesportsdb.ts, index.ts (registro)
│   │       ├── tv/manual.ts     Parser CSV/JSON + contrato para una fuente real
│   │       └── status.ts        Estado y log de cada integración
│   └── middleware.ts            Protege /admin (y la landing si se configura)
├── docker-compose.yml, drizzle.config.ts, vercel.json, .env.example
```

## 3. Modelo de datos

Definido en `src/db/schema.ts`. Todas las fechas en UTC (`timestamptz`); cada dato externo guarda su `source` (`DEMO`, `MANUAL`, `YOUTUBE`, `YOUTUBE_RSS`, `TMDB`, `JUSTWATCH`, `THESPORTSDB`).

| Entidad | Tabla | Campos clave |
|---|---|---|
| Usuario | `users` | email, password_hash, role, timezone, **region** (país del catálogo), language |
| Plataformas | `streaming_platforms` | slug, name, kind (SVOD/AVOD/VIDEO/SPORTS/TV), home_url, search_url_template (`{q}`), color, tmdb_provider_id, justwatch_provider_id, enabled |
| Suscripciones | `user_subscriptions` | user_id, platform_id, active |
| Preferencias | `content_preferences` | favorite_genres[], excluded_genres[], languages[], pesos 0–10 (estrenos, tendencias, géneros, ya visto) |
| Intereses | `followed_interests` | type (ACTOR/DIRECTOR/FRANCHISE/TOPIC), name, tmdb_id |
| Deportes | `sports`, `user_sports` | slug, external_name (nombre en el proveedor) |
| Seguimientos deportivos | `followed_sport_entities` | type (COMPETITION/TEAM/PLAYER), name, external_id, preferred_platform_id, reminder_minutes |
| Eventos deportivos | `sport_events` | competition, home/away, starts_at, status (SCHEDULED/LIVE/FINISHED/POSTPONED/CANCELLED), score, broadcasters[], platform_id, watch_url |
| Canales de YouTube | `youtube_channels` | channel_id, handle, uploads_playlist_id, category, priority, show_videos/lives/upcoming, enabled |
| Videos de YouTube | `youtube_videos` | id (videoId), published_at, duration_sec, live_status (NONE/LIVE/UPCOMING/COMPLETED), scheduled_start, concurrent_viewers |
| Películas y series | `titles` | tmdb_id, type, genres[], overview, poster/backdrop, release_date, popularity, is_trending, último/próximo episodio |
| Disponibilidad | `availabilities` | title_id, platform_id, **region**, offer_type (FLATRATE/FREE/ADS/RENT/BUY), url (deep link) |
| Canales de TV | `tv_channels` | name, watch_url, color, category, favorite, enabled, schedule_source |
| Programación | `tv_programs` | channel_id, title, starts_at, ends_at, source |
| Favoritos y listas | `list_items` | kind (WATCHLIST/FOLLOWING/FAVORITE) — FOLLOWING alimenta "Nuevos episodios" |
| Historial (futuro) | `watch_history` | title_id o external_ref, season, episode, progress |
| Operación | `api_cache`, `integration_status`, `integration_logs` | caché con vencimiento, salud y última actualización por fuente |

El modelo soporta varios usuarios; el MVP arma la landing con el primer admin (`lib/owner.ts`).

## 4. Diseño de la landing

**Pregunta que responde:** "¿qué tengo para ver ahora o más tarde hoy?". Por eso el elemento principal es la **línea de hoy**: una regla horaria desde una hora antes de ahora hasta la medianoche, con un marcador ámbar en la hora actual y cada evento ubicado en su horario (en vivo con borde rojo). Es lo único llamativo; el resto es sobrio.

```
┌─────────────────────────────────────────────────────────────────┐
│ [Z] Zapping   [ Buscar partido, serie, canal o video ]  ☾  Configurar │
│ (Todo) Deportes YouTube Series Películas Canales de TV   [Filtros] │
├─────────────────────────────────────────────────────────────────┤
│ ¿Qué veo hoy?            viernes 20 de noviembre, 20:38 h.        │
│                          3 en vivo y 3 más tarde.                 │
│ 19:00      20:00 ▌20:38      21:00      22:00      23:00    00:00 │
│   [River vs Racing]  ▌             [F1 PL2 22:08] [Boca 23:23]    │
│      [Live YouTube]  ▌                      [Stream 23:03]        │
├─────────────────────────────────────────────────────────────────┤
│ ● En vivo ahora 3                                                 │
│ [16:9 card] [16:9 card] [16:9 card] →                            │
│ Próximos eventos de hoy 4          (finalizados al final)         │
│ Nuevos episodios 3                 [póster] [póster] →            │
│ Últimos videos de tus canales      [16:9] [16:9] →   Ver más (n)  │
│ Novedades en tus plataformas       [póster] … →                   │
│ Recomendado para vos               [póster] … →                   │
│ Canales de TV                                                     │
│ ┌ Canal ──────── Ahora ─────────────── Después ────── [Ver en …] │
│ │ Telefe ★   ● Noticiero central ▬▬▭  21:30 Ficción               │
│ Última actualización de cada fuente · atribuciones                │
└─────────────────────────────────────────────────────────────────┘
```

**Componentes:** `Landing` (estado de filtros, reloj y refresco cada 2 min), `TonightRuler`, `Card` (variantes 16:9 y póster; sin imagen, el título en tipografía grande hace de imagen sobre el color de la plataforma), `StatusPill` (En vivo ahora, Empieza en X min, hoy 21:00, Nuevo episodio, Estreno, Finalizado…), `TvGuide`.

**Tarjeta:** imagen o arte tipográfico, estado, marcador si está en vivo/finalizado, plataforma (punto de color), categoría, etiqueta "Ejemplo" si corresponde, título, subtítulo, descripción, metadatos y botón "Ver en {plataforma}" que abre el enlace oficial en pestaña nueva (`rel="noopener noreferrer"`).

**Paleta** ("noche de zapping"): fondo azul de pantalla apagada `#11152a`, superficie `#191e37`, texto `#eceef8`, ámbar del indicador de hora `#ffb547`, rojo de señal en vivo `#ff4d6a`, azul catódico `#8ea7ff` para novedades. En modo claro se invierten fondo y texto y el ámbar se oscurece para contraste.

**Ranking:** en vivo primero; seguidos (equipos, canales prioritarios) arriba; recomendaciones por géneros favoritos × peso, tendencias × peso, idioma preferido e intereses (actores, franquicias). Los géneros excluidos no aparecen nunca y las recomendaciones solo incluyen títulos disponibles en plataformas con suscripción activa.

## 5. Diseño del backoffice

Protegido por middleware **y** por `requireAdmin()` en cada server action. Toda entrada se valida con zod; los mensajes vuelven como `?ok=` / `?error=`.

| Sección | Qué se configura |
|---|---|
| Integraciones | Estado por fuente (funcionando, con error, ejemplo), última actualización, errores, ítems, "Actualizar" por fuente o todo, qué claves están configuradas (sin mostrar valores) y registro reciente |
| Plataformas | País del catálogo; por plataforma: suscripción, mostrar/ocultar, sitio oficial, plantilla de búsqueda con `{q}`, color; alta de plataformas |
| Gustos | Géneros favoritos/excluidos, idiomas, pesos de estrenos/tendencias/géneros/visto, intereses |
| Deportes | Deportes seguidos; ligas, equipos y jugadores con ID externo opcional, plataforma donde lo mirás y aviso previo |
| YouTube | Alta por @handle, UC… o URL (resuelta con la API); orden con ▲▼; tema; mostrar videos/lives/próximos; activar/eliminar |
| Series que sigo | Lista y búsqueda (base local + TMDB) para seguir/dejar de seguir |
| Canales de TV | Alta/edición/borrado, favoritos, enlace oficial, importación de grilla CSV/JSON y borrado de programación |

## 6. Integraciones

Todas comparten `integrations/http.ts` (timeout, errores tipados AUTH/RATE_LIMIT/NOT_FOUND/TIMEOUT/…, credenciales tachadas en mensajes) y `cache.ts`.

| Fuente | Endpoints usados | Caché | Notas |
|---|---|---|---|
| YouTube Data API v3 | `channels.list` (id/forHandle), `playlistItems.list` (uploads), `videos.list` (snippet, contentDetails, liveStreamingDetails); `search.list?eventType=live` opcional | 10 min | ~3 unidades por canal por corrida. Sin clave: `youtube.com/feeds/videos.xml?channel_id=` |
| TMDB v3 | `/trending/all/day`, `/discover/{movie,tv}` con `watch_region` y `with_watch_providers`, `/tv/{id}`, `/{type}/{id}/watch/providers`, `/watch/providers/{type}`, `/search/multi` | 1–12 h | Los IDs de proveedor de TMDB se mapean solos por nombre, sin hardcodear |
| JustWatch Partner | `/contentpartner/v2/content/offers/object_type/{movie\|show}/id_type/tmdb/id/{id}/locale/{es_AR}?token=` | 12 h | Requiere token de partner. El esquema de respuesta está en la referencia OpenAPI del portal: `parseOffers()` es el único punto a validar antes de activarla; si no reconoce la forma, devuelve vacío y no rompe nada |
| TheSportsDB v1 | `eventsday.php?d=AAAA-MM-DD&s={deporte}` | 5 min | Clave pública "123" limitada; los livescores en tiempo real son de la v2 premium. El día argentino cruza dos fechas UTC, por eso se piden tres fechas |
| TV | Grilla manual CSV/JSON | — | `TvScheduleProvider` deja preparado el reemplazo por una fuente real (p. ej. XMLTV) |

Para sumar un proveedor deportivo (API-Football, Sportradar…), implementar `SportsProvider` en `integrations/sports/` y registrarlo en `index.ts`.

**Manejo de errores:** cada job registra salud, duración, ítems y error en `integration_status` y `integration_logs`. Si falla una fuente se conservan los datos previos; la caché devuelve el último valor válido (*stale-if-error*). En modo ejemplo, si una fuente falla y no hay datos reales guardados, se muestran ejemplos marcados para no dejar la sección vacía.

**Frecuencias** (worker / cron): deportes 5–10 min, YouTube 15–20 min, TV 1 h, TMDB 6 h, disponibilidad 12 h.

## 7. Seguridad

- Claves solo en el servidor (`import "server-only"` en todo módulo que las lee; nada con prefijo `NEXT_PUBLIC_`).
- Contraseñas con bcrypt (costo 12), límite de intentos por email, comparación en tiempo constante aunque el usuario no exista.
- Cookie de sesión httpOnly, `SameSite=Lax`, `Secure` en producción.
- `/api/cron/sync` exige `Authorization: Bearer CRON_SECRET` (comparación en tiempo constante).
- Toda URL externa pasa por `safeExternalUrl` (solo http/https) y se abre con `noopener noreferrer`.
- Encabezados de seguridad en `next.config.mjs`; `robots: noindex`.
- Opción `LANDING_REQUIRES_LOGIN=true` si la landing se publica en internet.

## 8. Reglas del producto aplicadas

- No se reproduce contenido: solo enlaces oficiales en pestaña nueva.
- Sin enlaces piratas: los enlaces vienen de la configuración de plataformas y canales o de fuentes oficiales.
- Atribuciones de TMDB, JustWatch, TheSportsDB y YouTube en el footer.
- Región inicial Argentina, editable desde Plataformas.
- Interfaz en español rioplatense.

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
                 │                     lib/cache.ts (TTL +     JustWatch · Olé          │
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
│   │       ├── sports/          types.ts (contrato), index.ts (registro), ole.ts (proveedor),
│   │       │                    ole-parser.ts (parser puro + test), schedule.ts (estado por horario),
│   │       │                    __fixtures__/ (respuesta de ejemplo para tests)
│   │       ├── tv/manual.ts     Parser CSV/JSON + contrato para una fuente real
│   │       └── status.ts        Estado y log de cada integración
│   └── middleware.ts            Protege /admin (y la landing si se configura)
├── docker-compose.yml, drizzle.config.ts, vercel.json, .env.example
```

## 3. Modelo de datos

Definido en `src/db/schema.ts`. Todas las fechas en UTC (`timestamptz`); cada dato externo guarda su `source` (`DEMO`, `MANUAL`, `YOUTUBE`, `YOUTUBE_RSS`, `TMDB`, `JUSTWATCH`, `OLE`).

| Entidad | Tabla | Campos clave |
|---|---|---|
| Usuario | `users` | email, password_hash, role, timezone, **region** (país del catálogo), language |
| Plataformas | `streaming_platforms` | slug, name, kind (SVOD/AVOD/VIDEO/SPORTS/TV), home_url, search_url_template (`{q}`), color, tmdb_provider_id, justwatch_provider_id, enabled |
| Suscripciones | `user_subscriptions` | user_id, platform_id, active |
| Preferencias | `content_preferences` | favorite_genres[], excluded_genres[], languages[], pesos 0–10 (estrenos, tendencias, géneros, ya visto) |
| Intereses | `followed_interests` | type (ACTOR/DIRECTOR/FRANCHISE/TOPIC), name, tmdb_id |
| Deportes | `sports`, `user_sports` | slug (coincide con la sección de Olé; la sync crea los que falten), external_name |
| Seguimientos deportivos | `followed_sport_entities` | type (COMPETITION/TEAM/PLAYER), name, external_id, preferred_platform_id, reminder_minutes |
| Eventos deportivos | `sport_events` | competition, home/away, starts_at, ends_at (estimado), status (SCHEDULED/LIVE/FINISHED/POSTPONED/CANCELLED), score, **channels** (jsonb `{slug, name}[]` del proveedor), broadcasters[] (nombres), platform_id y watch_url (solo datos de ejemplo) |
| Canales de la agenda | `sport_channel_mappings` | source, channel_slug, channel_name, platform_id (vacío = sin plataforma). Única por source + channel_slug |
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

**Tarjeta:** imagen o arte tipográfico, estado, marcador si está en vivo/finalizado, plataforma (punto de color), categoría, etiqueta "Ejemplo" si corresponde, título, subtítulo, descripción, metadatos y uno o más botones "Ver en {plataforma}" que abren el enlace oficial en pestaña nueva (`rel="noopener noreferrer"`). Un partido que pasa por Disney+ y por ESPN muestra "Ver en Disney+" y "Ver en Flow"; los canales sin plataforma asignada aparecen solo con su nombre.

**Paleta** ("noche de zapping"): fondo azul de pantalla apagada `#11152a`, superficie `#191e37`, texto `#eceef8`, ámbar del indicador de hora `#ffb547`, rojo de señal en vivo `#ff4d6a`, azul catódico `#8ea7ff` para novedades. En modo claro se invierten fondo y texto y el ámbar se oscurece para contraste.

**Ranking:** en vivo primero; seguidos (equipos, canales prioritarios) arriba; recomendaciones por géneros favoritos × peso, tendencias × peso, idioma preferido e intereses (actores, franquicias). Los géneros excluidos no aparecen nunca y las recomendaciones solo incluyen títulos disponibles en plataformas con suscripción activa.

## 5. Diseño del backoffice

Protegido por middleware **y** por `requireAdmin()` en cada server action. Toda entrada se valida con zod; los mensajes vuelven como `?ok=` / `?error=`.

| Sección | Qué se configura |
|---|---|
| Integraciones | Estado por fuente (funcionando, con error, ejemplo), última actualización, errores, ítems, "Actualizar" por fuente o todo, qué claves están configuradas (sin mostrar valores) y registro reciente |
| Plataformas | País del catálogo; por plataforma: suscripción, mostrar/ocultar, sitio oficial, plantilla de búsqueda con `{q}`, color; alta de plataformas |
| Gustos | Géneros favoritos/excluidos, idiomas, pesos de estrenos/tendencias/géneros/visto, intereses |
| Deportes | Deportes seguidos; **canales de la agenda → plataforma** (los canales nuevos se dan de alta solos; Disney+ y Flow vienen precargados para sus canales); ligas, equipos y jugadores con ID externo opcional, plataforma donde lo mirás y aviso previo |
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
| Olé (agenda deportiva) | HTML de `https://www.ole.com.ar/agenda-deportiva`, JSON embebido en `<script id="__NEXT_DATA__">` (`props.pageProps.matchConfig.content`) | 1 h | Ver detalle abajo |
| TV | Grilla manual CSV/JSON | — | `TvScheduleProvider` deja preparado el reemplazo por una fuente real (p. ej. XMLTV) |

Para sumar un proveedor deportivo (API-Football, Sportradar…), implementar `SportsProvider` en `integrations/sports/` (`fetchEvents()` devuelve todos los eventos con sus canales) y registrarlo en `index.ts`; se usa el primero de la lista.

### Deportes: agenda de Olé

- **Fuente:** la página `/agenda-deportiva` (permitida por robots.txt, que bloquea `/_next/` y `/api/`). El JSON público `/wg-agenda-deportiva/json/agenda.json` no trae eventos. La página no acepta fecha ni deporte como parámetro y devuelve **hasta 50 eventos** desde el día de hoy (unos 4 días): se hace una sola consulta y se guarda todo, así los días siguientes se completan a medida que entran en esa ventana.
- **Pedido:** `fetchExternal` con `User-Agent: Zapping/0.1` (Olé corta conexiones sin User-Agent de cliente) dentro de `cached("ole:agenda:v1", 1 h)` con *stale-if-error*. Se cachean los eventos ya parseados, no el HTML. Si la fuente falla y hay caché, el job queda OK con el aviso "se usan los últimos datos guardados".
- **Parser** (`ole-parser.ts`, sin red ni base): hora UTC de `startDate`; deporte de la sección (`eventos-argentina/futbol` → `futbol`); competencia de `tagsEvent.name`; equipos de Opta (`related.mams`) o, si no hay, del título partido por "vs"; canales de `tagsChannel` (`{slug, name}`). Los ítems sin ID, título o fecha válida se saltean; si falta `__NEXT_DATA__` o `matchConfig.content`, error `PARSE`. Tests: `npm test` con el fixture `__fixtures__/ole-agenda.html` (respuesta real recortada).
- **Estado por horario** (`schedule.ts`): Olé no informa en vivo ni resultado. `ends_at` = inicio + duración estimada por deporte (`SPORT_DURATION_MIN`, configurable en código; 150 min por defecto) y el estado (programado / en vivo / finalizado) se recalcula **al leer**, en `lib/feed/build.ts`, para que no quede viejo entre sincronizaciones.
- **Canales → plataformas:** la sync da de alta cada canal nuevo en `sport_channel_mappings`. La primera vez toma la plataforma de `DEFAULT_CHANNEL_MAPPINGS` (`lib/demo/catalog.ts`): `disney-premium` → Disney+; ESPN, ESPN 2, ESPN 3, ESPN Premium, ESPN +, TyC Sports (y 2), DSports (2 y +), TNT Sports y 117 Flow → Flow. Después se edita en el backoffice y la sync no lo pisa. Si la plataforma por defecto (p. ej. Flow) no existe en la base, se crea desde el catálogo.
- **Qué guarda y qué muestra:** se guardan **todos** los eventos (los deportes que no existen se crean). El feed filtra por deportes seguidos (`user_sports`) y por plataformas: un botón "Ver en …" por cada plataforma con suscripción activa; los canales sin plataforma se muestran solo con el nombre. Si el evento tiene canales asignados a plataformas pero ninguna está activa, se oculta. Si todos sus canales están sin asignar, se muestra sin botón.
- **Limitaciones:** los datos los carga a mano la redacción de Olé (puede haber etiquetas equivocadas, p. ej. una competencia mal asignada); no hay resultados ni livescores; si cambia el formato de la página, el parser falla con `PARSE` y la landing sigue mostrando lo último guardado.

**Manejo de errores:** cada job registra salud, duración, ítems y error en `integration_status` y `integration_logs`. Si falla una fuente se conservan los datos previos; la caché devuelve el último valor válido (*stale-if-error*). En modo ejemplo, si una fuente falla y no hay datos reales guardados, se muestran ejemplos marcados para no dejar la sección vacía.

**Frecuencias** (worker / cron): deportes 5–10 min (con la caché de 1 h, Olé se consulta como mucho una vez por hora), YouTube 15–20 min, TV 1 h, TMDB 6 h, disponibilidad 12 h.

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
- Atribuciones de TMDB, JustWatch, Olé y YouTube en el footer.
- Región inicial Argentina, editable desde Plataformas.
- Interfaz en español rioplatense.

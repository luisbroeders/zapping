# Zapping · ¿Qué veo hoy?

Landing personal que junta en una sola pantalla lo que tenés para ver **hoy**: deportes en vivo, videos y lives de tus canales de YouTube, episodios nuevos de tus series, estrenos y recomendaciones en tus plataformas, y la grilla de los canales de TV. No reproduce nada: cada botón abre el sitio oficial en una pestaña nueva.

> Sobre el nombre: "Zapping" es lo que hacemos cuando no sabemos qué ver, y en Argentina se entiende sin explicación. El nombre se cambia en un solo lugar (`src/app/layout.tsx` y el logo del header).

## Qué incluye este MVP

- **Landing** mobile-first con modo claro/oscuro: línea de tiempo de hoy, "En vivo ahora", próximos eventos, nuevos episodios, últimos videos, novedades en tus plataformas, recomendaciones y grilla de TV ahora/después. Filtros por tipo, plataforma, género, deporte, canal, estado y día (hoy/mañana), buscador y "Ver más" por sección.
- **Backoffice** con login: plataformas y suscripciones, país del catálogo, gustos (géneros, idiomas, intereses, prioridades), deportes y seguimientos, canales de YouTube (orden, filtros), series que seguís, canales de TV con carga de grilla en CSV/JSON, y estado de integraciones con refresco manual.
- **Integraciones modulares** con caché en PostgreSQL y *stale-if-error*: YouTube Data API v3 (con alternativa RSS sin clave), TMDB, JustWatch Partner API (opcional), agenda deportiva de Olé (sin clave, con canal de transmisión) y grilla manual de TV.
- **Datos de ejemplo** marcados como "Ejemplo" mientras una integración no está configurada.

## Levantarlo en local

Requisitos: Node.js 20+ y PostgreSQL 14+ (o Docker).

```bash
# 1. Dependencias
npm install

# 2. Base de datos (con Docker; si ya tenés Postgres, saltealo)
docker compose up -d

# 3. Variables de entorno
cp .env.example .env
#   Completá al menos AUTH_SECRET (openssl rand -base64 48), ADMIN_EMAIL y ADMIN_PASSWORD.
#   Las claves de API son opcionales para arrancar.

# 4. Crear las tablas y cargar datos iniciales
npm run db:migrate      # aplica drizzle/0000_init.sql
npm run db:seed         # usuario admin, plataformas, deportes, canales y primera sincronización

# 5. Arrancar
npm run dev             # http://localhost:3000  ·  backoffice en /admin
```

Para que los datos se actualicen solos en local, en otra terminal: `npm run worker`. También podés forzar una sincronización con `npm run sync` (o `npm run sync -- youtube`).

## Variables de entorno

| Variable | Obligatoria | Para qué |
|---|---|---|
| `DATABASE_URL` | Sí | Conexión a PostgreSQL |
| `AUTH_SECRET` | Sí | Firma de la cookie de sesión (mín. 32 caracteres) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Para el seed | Usuario del backoffice |
| `CRON_SECRET` | En producción | Protege `/api/cron/sync` |
| `LANDING_REQUIRES_LOGIN` | No | `true` para pedir login también en la landing |
| `DEMO_MODE` | No (default `true`) | Datos de ejemplo en fuentes sin credenciales |
| `DEFAULT_REGION`, `APP_TIMEZONE` | No | `AR` y `America/Argentina/Buenos_Aires` |
| `YOUTUBE_API_KEY` | No | Videos, lives y streams programados. Sin clave: RSS |
| `YOUTUBE_SEARCH_LIVE` | No | Usa `search.list` (100 unidades) para detectar lives |
| `TMDB_READ_ACCESS_TOKEN` o `TMDB_API_KEY` | No | Catálogo, imágenes, series y disponibilidad |
| `TMDB_LANGUAGE` | No | Default `es-AR` |
| `JUSTWATCH_PARTNER_TOKEN`, `JUSTWATCH_LOCALE` | No | Deep links por plataforma (requiere acuerdo de partner) |

Todas se leen solo en el servidor (`src/lib/env.ts`); ninguna se expone al navegador.

## Scripts

| Comando | Qué hace |
|---|---|
| `npm run dev` / `build` / `start` | Next.js |
| `npm run db:migrate` | Aplica migraciones de `drizzle/` |
| `npm run db:generate` | Genera una migración nueva después de tocar `src/db/schema.ts` |
| `npm run db:push` | Sincroniza el esquema sin migración (solo desarrollo) |
| `npm run db:studio` | Explorador visual de la base |
| `npm run db:seed` | Datos iniciales + primera sincronización |
| `npm run sync [-- fuente]` | Sincroniza `sports`, `youtube`, `tmdb`, `availability` o `tv` |
| `npm run worker` | Tareas programadas para self-hosting |
| `npm test` | Tests unitarios (`node:test` vía tsx), p. ej. el parser de la agenda de Olé |
| `npm run create-admin -- email "clave"` | Crea o resetea un admin |

## Despliegue

- **Vercel**: definí las variables, usá un Postgres administrado (Neon, Supabase, Vercel Postgres) y `vercel.json` ya trae los crons. En el plan Hobby los crons corren como mucho una vez por día; para frecuencias menores usá un cron externo (GitHub Actions, cron-job.org) llamando a `/api/cron/sync?source=…` con `Authorization: Bearer $CRON_SECRET`.
- **VPS / Docker / Railway**: `npm run build && npm start` más `npm run worker` como segundo proceso.

## Documentación

- [`docs/ARQUITECTURA.md`](docs/ARQUITECTURA.md): arquitectura, estructura de carpetas, modelo de datos, diseño de la landing y del backoffice, integraciones y decisiones.
- [`docs/ITERACIONES.md`](docs/ITERACIONES.md): plan de iteraciones futuras.

## Atribuciones

Este producto usa la API de TMDB pero no está avalado ni certificado por TMDB. La disponibilidad proviene de JustWatch (directamente o vía TMDB). Agenda deportiva de Olé. Videos vía YouTube API Services; su uso está sujeto a los Términos de servicio de YouTube API.

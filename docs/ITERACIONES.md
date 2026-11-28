# Plan de iteraciones

Cada iteración es entregable por separado. El modelo de datos ya contempla la mayoría (`watch_history`, `list_items`, `reminder_minutes`).

## Iteración 1 — Datos reales y operación (1–2 semanas)
- Cargar claves de YouTube y TMDB; mapear tus canales y series reales.
- Validar el parser de JustWatch contra la referencia OpenAPI si se consigue el token de partner.
- Verificar nombres e IDs de ligas en TheSportsDB (`search_all_leagues.php`) o sumar un proveedor con cobertura argentina más fuerte (API-Football) y livescores reales.
- Tabla de "canales de transmisión por competencia" para resolver dónde se ve cada partido en Argentina cuando la fuente no lo informa.
- Tests: unitarios de `time.ts`, parsers (TV, TheSportsDB, JustWatch) y ranking; e2e con Playwright de landing y backoffice.

## Iteración 2 — Alertas y notificaciones
- Recordatorios previos al inicio de eventos usando `reminder_minutes` (Web Push con service worker; alternativa por Telegram o email).
- Alertas de partidos de equipos seguidos: inicio, gol, final (requiere livescores).
- Aviso de episodio nuevo de series seguidas.

## Iteración 3 — "Mi lista" y "Continuar viendo"
- Agregar/quitar de Mi lista desde cada tarjeta (`list_items` WATCHLIST/FAVORITE).
- Marcar como visto y progreso manual (`watch_history`); aplicar el peso "contenido ya visto" en el ranking.
- Sección "Continuar viendo" en la landing.

## Iteración 4 — Recomendaciones personalizadas
- Señales implícitas: clics en "Ver en…", títulos marcados como vistos o descartados.
- Afinidad por actores y directores con `/movie/{id}/credits` de TMDB.
- Explicación de cada recomendación ("Porque viste…").

## Iteración 5 — Calendario semanal
- Vista de 7 días con deportes, estrenos y episodios; exportación iCal por deporte o serie.
- Filtro de fecha libre en la landing (hoy ya hay hoy/mañana).

## Iteración 6 — Búsqueda global
- Buscador que consulta TMDB, YouTube y eventos además de lo ya cargado, con dónde verlo en tu región.
- Atajo de teclado y resultados agrupados por tipo.

## Iteración 7 — Plataforma
- Login con Google (Auth.js) y perfiles por persona en la casa.
- Importar suscripciones de YouTube con OAuth 2.0 (`subscriptions.list?mine=true`).
- PWA instalable con modo offline sobre la última versión del feed.
- Redis para caché y colas si crece el volumen; observabilidad (Sentry) y alertas cuando una integración queda en error.
- Fuente de grilla de TV automática (XMLTV o acuerdo con un proveedor de EPG) implementando `TvScheduleProvider`.

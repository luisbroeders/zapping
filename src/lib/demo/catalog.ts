/**
 * Datos base que se cargan con el seed: plataformas, deportes, canales de TV
 * y seguimientos iniciales. Las URLs son los sitios oficiales de cada servicio
 * y se pueden editar desde el backoffice.
 *
 * `searchUrlTemplate` solo se completa donde la búsqueda oficial por URL es
 * conocida y estable; en el resto, el botón lleva a la home de la plataforma.
 */
export const PLATFORMS = [
  { slug: "netflix", name: "Netflix", kind: "SVOD", homeUrl: "https://www.netflix.com", searchUrlTemplate: "https://www.netflix.com/search?q={q}", color: "#E50914", sortOrder: 10 },
  { slug: "disney-plus", name: "Disney+", kind: "SVOD", homeUrl: "https://www.disneyplus.com", searchUrlTemplate: null, color: "#1A3FD6", sortOrder: 20 },
  { slug: "prime-video", name: "Prime Video", kind: "SVOD", homeUrl: "https://www.primevideo.com", searchUrlTemplate: null, color: "#1399FF", sortOrder: 30 },
  { slug: "hbo-max", name: "HBO Max", kind: "SVOD", homeUrl: "https://www.hbomax.com", searchUrlTemplate: null, color: "#6B2BD9", sortOrder: 40 },
  { slug: "paramount-plus", name: "Paramount+", kind: "SVOD", homeUrl: "https://www.paramountplus.com", searchUrlTemplate: null, color: "#0064FF", sortOrder: 50 },
  { slug: "apple-tv", name: "Apple TV", kind: "SVOD", homeUrl: "https://tv.apple.com", searchUrlTemplate: null, color: "#8E8E93", sortOrder: 60 },
  { slug: "youtube", name: "YouTube", kind: "VIDEO", homeUrl: "https://www.youtube.com", searchUrlTemplate: "https://www.youtube.com/results?search_query={q}", color: "#FF0033", sortOrder: 70 },
  { slug: "espn", name: "ESPN", kind: "SPORTS", homeUrl: "https://www.espn.com.ar", searchUrlTemplate: null, color: "#D50A0A", sortOrder: 80 },
  { slug: "tyc-sports", name: "TyC Sports", kind: "SPORTS", homeUrl: "https://www.tycsports.com", searchUrlTemplate: null, color: "#E4002B", sortOrder: 90 },
  { slug: "dsports", name: "DSports", kind: "SPORTS", homeUrl: "https://www.directvgo.com", searchUrlTemplate: null, color: "#00A3E0", sortOrder: 100 },
  { slug: "flow", name: "Flow", kind: "TV", homeUrl: "https://www.flow.com.ar", searchUrlTemplate: null, color: "#00C2C7", sortOrder: 105 },
  { slug: "f1-tv", name: "F1 TV", kind: "SPORTS", homeUrl: "https://f1tv.formula1.com", searchUrlTemplate: null, color: "#E10600", sortOrder: 110 },
  { slug: "nba-league-pass", name: "NBA League Pass", kind: "SPORTS", homeUrl: "https://www.nba.com/watch", searchUrlTemplate: null, color: "#1D428A", sortOrder: 120 },
] as const;

export const DEFAULT_SUBSCRIPTIONS = ["netflix", "disney-plus", "prime-video", "hbo-max", "youtube", "espn", "flow"];

/**
 * Canales de la agenda deportiva (slug de Olé) → plataforma (slug de PLATFORMS).
 * Se aplican solo cuando la sync detecta un canal por primera vez; después se
 * editan en el backoffice (Deportes → Canales de la agenda) y no se pisan.
 */
export const DEFAULT_CHANNEL_MAPPINGS: Record<string, string> = {
  "disney-premium": "disney-plus",
  espn: "flow",
  "espn-2": "flow",
  "espn-3": "flow",
  "espn-premium": "flow",
  "espn-": "flow", // "ESPN +" en Olé
  "tnt-sports": "flow",
  "117-flow": "flow",
  "tyc-sports": "flow",
  "tyc-sports-2": "flow",
  dsports: "flow",
  "dsports-2": "flow",
  "dsports-": "flow", // "DSports +" en Olé
};

/**
 * El `slug` coincide con la sección de la agenda de Olé (eventos-argentina/{slug}).
 * Si Olé trae un deporte que no está acá, la sync lo crea solo.
 */
export const SPORTS = [
  { slug: "futbol", name: "Fútbol", externalName: "Fútbol", icon: "⚽", sortOrder: 10 },
  { slug: "tenis", name: "Tenis", externalName: "Tenis", icon: "🎾", sortOrder: 20 },
  { slug: "basquet", name: "Básquet", externalName: "Básquet", icon: "🏀", sortOrder: 30 },
  { slug: "automovilismo", name: "Automovilismo", externalName: "Automovilismo", icon: "🏁", sortOrder: 40 },
  { slug: "rugby", name: "Rugby", externalName: "Rugby", icon: "🏉", sortOrder: 50 },
  { slug: "voley", name: "Vóley", externalName: "Vóley", icon: "🏐", sortOrder: 60 },
] as const;

export const DEFAULT_FOLLOWED_SPORTS = ["futbol", "tenis", "basquet", "automovilismo"];

/**
 * Seguimientos iniciales. Un proveedor deportivo los matchea por nombre (sin
 * distinguir mayúsculas) y, si se carga, por ID externo.
 */
export const DEFAULT_FOLLOWS = [
  { sport: "futbol", type: "COMPETITION", name: "Argentinian Primera Division", platform: "espn" },
  { sport: "futbol", type: "COMPETITION", name: "Copa Libertadores", platform: "espn" },
  { sport: "futbol", type: "COMPETITION", name: "UEFA Champions League", platform: "espn" },
  { sport: "futbol", type: "COMPETITION", name: "English Premier League", platform: "espn" },
  { sport: "futbol", type: "TEAM", name: "River Plate", platform: "espn" },
  { sport: "futbol", type: "TEAM", name: "Boca Juniors", platform: "espn" },
  { sport: "basquet", type: "COMPETITION", name: "NBA", platform: "nba-league-pass" },
  { sport: "automovilismo", type: "COMPETITION", name: "Formula 1", platform: "f1-tv" },
  { sport: "tenis", type: "COMPETITION", name: "ATP World Tour", platform: "espn" },
] as const;

export const TV_CHANNELS = [
  { slug: "telefe", name: "Telefe", watchUrl: "https://telefe.com", color: "#0A6CFF", category: "Aire", sortOrder: 10, favorite: true },
  { slug: "eltrece", name: "eltrece", watchUrl: "https://www.eltrecetv.com.ar", color: "#E30613", category: "Aire", sortOrder: 20, favorite: true },
  { slug: "tv-publica", name: "TV Pública", watchUrl: "https://www.tvpublica.com.ar", color: "#00A0DF", category: "Aire", sortOrder: 30, favorite: false },
  { slug: "espn", name: "ESPN", watchUrl: "https://www.espn.com.ar", color: "#D50A0A", category: "Deportes", sortOrder: 40, favorite: true },
  { slug: "tyc-sports", name: "TyC Sports", watchUrl: "https://www.tycsports.com", color: "#E4002B", category: "Deportes", sortOrder: 50, favorite: false },
  { slug: "dsports", name: "DSports", watchUrl: "https://www.directvgo.com", color: "#00A3E0", category: "Deportes", sortOrder: 60, favorite: false },
] as const;

export const DEFAULT_PREFERENCES = {
  favoriteGenres: ["suspenso", "ciencia_ficcion", "drama", "documental"],
  excludedGenres: ["terror", "reality"],
  languages: ["es", "en"],
};

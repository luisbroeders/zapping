/**
 * Géneros normalizados. Las claves son estables y se guardan en la base;
 * las etiquetas se muestran en la UI. Los IDs numéricos son los géneros
 * oficiales de TMDB (/genre/movie/list y /genre/tv/list).
 */
export const GENRES = {
  accion: "Acción",
  aventura: "Aventura",
  animacion: "Animación",
  comedia: "Comedia",
  crimen: "Crimen",
  documental: "Documental",
  drama: "Drama",
  familia: "Familia",
  fantasia: "Fantasía",
  historia: "Historia",
  terror: "Terror",
  musica: "Música",
  misterio: "Misterio",
  romance: "Romance",
  ciencia_ficcion: "Ciencia ficción",
  suspenso: "Suspenso",
  belica: "Bélica",
  western: "Western",
  infantil: "Infantil",
  reality: "Reality",
  noticias: "Noticias",
  talk_show: "Talk show",
  telenovela: "Telenovela",
  politica: "Política",
} as const;

export type GenreKey = keyof typeof GENRES;
export const GENRE_KEYS = Object.keys(GENRES) as GenreKey[];

export const TMDB_GENRE_MAP: Record<number, GenreKey[]> = {
  28: ["accion"],
  12: ["aventura"],
  16: ["animacion"],
  35: ["comedia"],
  80: ["crimen"],
  99: ["documental"],
  18: ["drama"],
  10751: ["familia"],
  14: ["fantasia"],
  36: ["historia"],
  27: ["terror"],
  10402: ["musica"],
  9648: ["misterio"],
  10749: ["romance"],
  878: ["ciencia_ficcion"],
  10770: ["drama"],
  53: ["suspenso"],
  10752: ["belica"],
  37: ["western"],
  // TV
  10759: ["accion", "aventura"],
  10762: ["infantil"],
  10763: ["noticias"],
  10764: ["reality"],
  10765: ["ciencia_ficcion", "fantasia"],
  10766: ["telenovela"],
  10767: ["talk_show"],
  10768: ["belica", "politica"],
};

export function genresFromTmdbIds(ids: number[] = []): GenreKey[] {
  const out = new Set<GenreKey>();
  for (const id of ids) for (const g of TMDB_GENRE_MAP[id] ?? []) out.add(g);
  return [...out];
}

export function genreLabel(key: string) {
  return (GENRES as Record<string, string>)[key] ?? key;
}

export const LANGUAGES: Record<string, string> = {
  es: "Español",
  en: "Inglés",
  pt: "Portugués",
  fr: "Francés",
  it: "Italiano",
  de: "Alemán",
  ja: "Japonés",
  ko: "Coreano",
};

export const REGIONS: Record<string, string> = {
  AR: "Argentina",
  UY: "Uruguay",
  CL: "Chile",
  MX: "México",
  ES: "España",
  US: "Estados Unidos",
  BR: "Brasil",
  CO: "Colombia",
};

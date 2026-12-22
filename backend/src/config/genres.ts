/**
 * Main genres used in the Track table and, later, in the game's genre choice.
 * Only categories that Spotify or YouTube also use as main genres; niche
 * subgenres map to one or two of these.
 */
export const MAIN_GENRES = [
  "pop",
  "rock",
  "hip-hop",
  "electronic",
  "dance",
  "r&b",
  "indie",
  "metal",
  "punk",
  "disco",
  "funk",
  "jazz",
  "blues",
  "country",
  "folk",
  "latin",
  "reggae",
  "k-pop",
  "soundtrack",
  "mulatós",
  "magyar nóta",
] as const;

export type MainGenre = (typeof MAIN_GENRES)[number];

/** Genres that only exist as Hungarian music. */
export const HUNGARIAN_ONLY_GENRES: MainGenre[] = ["mulatós", "magyar nóta"];

/** Lowercase, no accents, letters and digits only: "Hip-Hop" -> "hiphop". */
export function getGenreKey(genre: string): string {
  return genre
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

/**
 * Known spellings and subgenres, by genre key. Anything not listed here is
 * classified once by Gemini in the track fix script.
 */
export const GENRE_ALIASES: Record<string, MainGenre[]> = {
  // Main genres and spellings
  ...Object.fromEntries(MAIN_GENRES.map((genre) => [getGenreKey(genre), [genre]])),
  rap: ["hip-hop"],
  rnb: ["r&b"],
  soul: ["r&b"],
  edm: ["dance"],
  electronica: ["electronic"],
  elektronikus: ["electronic"],
  elektronikuszene: ["electronic"],
  diszko: ["disco"],
  alternative: ["indie"],
  alternativ: ["indie"],

  // Pop
  dancepop: ["pop", "dance"],
  synthpop: ["pop", "electronic"],
  electropop: ["pop", "electronic"],
  poprock: ["pop", "rock"],
  latinpop: ["latin", "pop"],
  indiepop: ["indie", "pop"],
  poppunk: ["punk", "pop"],
  poprap: ["pop", "hip-hop"],
  teenpop: ["pop"],
  bubblegumpop: ["pop"],
  artpop: ["pop"],
  altpop: ["pop", "indie"],
  alternativepop: ["pop", "indie"],
  mainstreampop: ["pop"],
  modernpop: ["pop"],
  pophits: ["pop"],
  popballad: ["pop"],
  ballad: ["pop"],
  powerballad: ["rock"],
  jpop: ["pop"],
  hungarianpop: ["pop"],
  discopop: ["disco", "pop"],
  funkpop: ["funk", "pop"],
  folkpop: ["folk", "pop"],
  countrypop: ["country", "pop"],
  popcountry: ["country", "pop"],
  jazzpop: ["jazz", "pop"],
  powerpop: ["pop", "rock"],
  hyperpop: ["pop", "electronic"],
  schlager: ["pop"],
  chanson: ["pop"],

  // Rock
  alternativerock: ["rock", "indie"],
  hardrock: ["rock"],
  indierock: ["indie", "rock"],
  hungarianrock: ["rock"],
  grunge: ["rock"],
  postgrunge: ["rock"],
  britpop: ["rock", "indie"],
  punkrock: ["punk", "rock"],
  folkrock: ["folk", "rock"],
  funkrock: ["funk", "rock"],
  raprock: ["rock", "hip-hop"],
  garagerock: ["rock"],
  garagerockrevival: ["rock", "indie"],
  postpunkrevival: ["indie", "rock"],
  postpunk: ["punk", "rock"],
  rockandroll: ["rock"],
  rocknroll: ["rock"],
  softrock: ["rock"],
  glamrock: ["rock"],
  gothicrock: ["rock"],
  progressiverock: ["rock"],
  bluesrock: ["blues", "rock"],
  jazzrock: ["jazz", "rock"],
  electronicrock: ["rock", "electronic"],
  stonerrock: ["rock"],
  latinrock: ["latin", "rock"],
  pianorock: ["rock"],
  modernrock: ["rock"],
  artrock: ["rock"],
  slackerrock: ["indie", "rock"],
  newwave: ["rock", "pop"],
  beat: ["rock"],

  // Metal and punk
  heavymetal: ["metal"],
  numetal: ["metal", "hip-hop"],
  rapmetal: ["metal", "hip-hop"],
  folkmetal: ["metal", "folk"],
  metalcore: ["metal"],
  thrashmetal: ["metal"],
  glammetal: ["metal"],
  electronicore: ["metal", "electronic"],
  skapunk: ["punk"],
  celticpunk: ["punk", "folk"],
  dancepunk: ["punk", "dance"],

  // Hip-hop
  trap: ["hip-hop"],
  drill: ["hip-hop"],
  gangstarap: ["hip-hop"],
  hardcorerap: ["hip-hop"],
  hardcorehiphop: ["hip-hop"],
  undergroundrap: ["hip-hop"],
  undergroundhiphop: ["hip-hop"],
  consciousrap: ["hip-hop"],
  conscioushiphop: ["hip-hop"],
  abstracthiphop: ["hip-hop"],
  alternativehiphop: ["hip-hop", "indie"],
  alternativerap: ["hip-hop", "indie"],
  experimentalhiphop: ["hip-hop"],
  experimentalrap: ["hip-hop"],
  jazzrap: ["hip-hop", "jazz"],
  funkrap: ["hip-hop", "funk"],
  emorap: ["hip-hop"],
  countryrap: ["hip-hop", "country"],
  boombap: ["hip-hop"],
  hungarianhiphop: ["hip-hop"],
  hungarianrap: ["hip-hop"],
  glitchhop: ["electronic", "hip-hop"],
  triphop: ["electronic", "hip-hop"],

  // R&B
  alternativernb: ["r&b", "indie"],
  motown: ["r&b"],

  // Dance (house side) and electronic (techno side)
  house: ["dance"],
  deephouse: ["dance"],
  frenchhouse: ["dance"],
  electrohouse: ["dance", "electronic"],
  progressivehouse: ["dance"],
  discohouse: ["dance", "disco"],
  acidhouse: ["dance", "electronic"],
  garagehouse: ["dance"],
  afrohouse: ["dance"],
  hiphouse: ["dance", "hip-hop"],
  eurodance: ["dance"],
  eurodisco: ["disco", "dance"],
  italodisco: ["disco", "dance"],
  nudisco: ["disco", "dance"],
  hinrg: ["dance", "disco"],
  rave: ["dance", "electronic"],
  techno: ["electronic"],
  trance: ["electronic"],
  dreamtrance: ["electronic"],
  ambient: ["electronic"],
  downtempo: ["electronic"],
  synthwave: ["electronic"],
  bigbeat: ["electronic"],
  experimental: ["electronic"],

  // Latin, reggae, folk, jazz, others
  reggaeton: ["latin"],
  salsa: ["latin"],
  bachata: ["latin"],
  latin: ["latin"],
  reggaefusion: ["reggae", "pop"],
  dancehall: ["reggae"],
  soca: ["latin", "dance"],
  indiefolk: ["indie", "folk"],
  neofolk: ["folk"],
  singersongwriter: ["folk"],
  acoustic: ["folk"],
  swing: ["jazz"],
  acidjazz: ["jazz", "funk"],
  musical: ["soundtrack"],
  jrock: ["rock"],
  cziganyzene: ["magyar nóta"],
  ciganyzene: ["magyar nóta"],
  magyarnota: ["magyar nóta"],
  mulatos: ["mulatós"],
};

/** Main genres for one tag, or null when the tag is unknown. */
export function mapGenreToMainGenres(genre: string): MainGenre[] | null {
  return GENRE_ALIASES[getGenreKey(genre)] ?? null;
}

/** Main genres for a song's tags, most supported first; unknown tags are dropped. */
export function mapToMainGenres(genres: string[], limit = 3): MainGenre[] {
  const scores = new Map<MainGenre, number>();

  for (const genre of genres) {
    for (const mainGenre of mapGenreToMainGenres(genre) ?? []) {
      scores.set(mainGenre, (scores.get(mainGenre) ?? 0) + 1);
    }
  }

  return [...scores.entries()]
    .sort((first, second) => second[1] - first[1])
    .map(([mainGenre]) => mainGenre)
    .slice(0, limit);
}

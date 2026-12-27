export type WheelId = 'regular' | 'halloween' | 'christmas'

export type Person = {
  id: string
  name: string
  color: string
  sortOrder: number
}

export type WatchProvider = {
  id: number
  name: string
  logoPath: string | null
}

export type WatchProviders = {
  link: string | null
  stream: WatchProvider[]
  rent: WatchProvider[]
  buy: WatchProvider[]
}

export type WheelEntry = {
  id: string
  wheelId: WheelId
  personId: string
  tmdbId: number
  title: string
  posterPath: string | null
  certification: string | null
  watchProviders: WatchProviders | null
  addedAt: number
}

export type HistoryRow = {
  id: string
  tmdbId: number
  title: string
  posterPath: string | null
  certification: string | null
  personId: string
  wheelId: WheelId
  pickedAt: number
  wonAt: number | null
  /** Set when the family watched a different movie than the one the wheel landed on. */
  watchedTmdbId: number | null
  watchedTitle: string | null
  watchedPosterPath: string | null
  watchedCertification: string | null
}

export type Settings = {
  /** True when a TMDB key is available on the server (env or stored setting). */
  tmdbConfigured: boolean
  /** When true, the key comes from TMDB_API_KEY and cannot be changed in the UI. */
  tmdbKeyManagedByServer: boolean
  watchRegion: string
}

export type AppState = {
  settings: Settings
  people: Person[]
  entries: WheelEntry[]
  history: HistoryRow[]
  calendarWheel: WheelId
}

export type ApiErrorBody = {
  error: string
  code?:
    | 'COOLDOWN'
    | 'RATING_BLOCKED'
    | 'RATING_MISSING'
    | 'THEME'
    | 'INCOMPLETE'
    | 'NOT_FOUND'
    | 'DB'
    | 'UNAUTHORIZED'
  personName?: string
  pickedAt?: number
  certification?: string | null
  theme?: 'halloween' | 'christmas'
}

export type SpinResult = {
  entry: WheelEntry
  person: Person
}

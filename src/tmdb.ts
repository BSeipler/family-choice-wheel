import { isAllowedRating, isBlockedRating } from '../shared/ratings.ts'
import type { WatchProviders } from '../shared/types.ts'
import { parseJson } from './api.ts'

const IMG = 'https://image.tmdb.org/t/p'

export type SearchMovie = {
  id: number
  title: string
  originalTitle: string
  year: string
  posterPath: string | null
  overview: string
  certification: string | null
}

export function posterUrl(path: string | null | undefined, size: 'w92' | 'w185' | 'w342' | 'w500' = 'w342'): string | null {
  if (!path) return null
  return `${IMG}/${size}${path}`
}

export function providerLogo(path: string | null | undefined): string | null {
  if (!path) return null
  return `${IMG}/w92${path}`
}

export async function searchMovies(query: string): Promise<SearchMovie[]> {
  const res = await fetch(`/api/tmdb-search?${new URLSearchParams({ q: query })}`)
  const data = await parseJson<{ results: SearchMovie[] }>(res)
  return data.results
}

export async function getMovieDetails(tmdbId: number, region: string): Promise<{
  keywords: string[]
  watchProviders: WatchProviders
}> {
  const params = new URLSearchParams({ id: String(tmdbId), region: region.toUpperCase() })
  const res = await fetch(`/api/tmdb-details?${params}`)
  return parseJson(res)
}

export function ratingLabel(cert: string | null): string {
  if (!cert) return 'NR'
  return cert
}

export function ratingTone(cert: string | null): 'ok' | 'missing' | 'blocked' {
  if (isBlockedRating(cert)) return 'blocked'
  if (isAllowedRating(cert)) return 'ok'
  return 'missing'
}
import type { ApiErrorBody, AppState, Person, SpinResult, WheelId } from '../shared/types.ts'

export async function parseJson<T>(res: Response): Promise<T> {
  const data: unknown = await res.json()
  if (!res.ok) {
    const body = data as ApiErrorBody
    const err = new Error(body.error || res.statusText) as Error & { body: ApiErrorBody }
    err.body = body
    throw err
  }
  return data as T
}

export function isApiError(err: unknown): err is Error & { body: ApiErrorBody } {
  return err instanceof Error && 'body' in err
}

export async function fetchSession(): Promise<boolean> {
  const res = await fetch('/api/session')
  if (!res.ok) return false
  const data = (await res.json()) as { ok?: boolean }
  return Boolean(data.ok)
}

export async function login(password: string): Promise<void> {
  const res = await fetch('/api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  })
  await parseJson(res)
}

export async function logout(): Promise<void> {
  await fetch('/api/logout', { method: 'POST' })
}

export async function fetchState(): Promise<AppState> {
  const res = await fetch('/api/state')
  return parseJson<AppState>(res)
}

export async function saveSettings(watchRegion: string, tmdbApiKey?: string): Promise<void> {
  const res = await fetch('/api/settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      watchRegion,
      ...(tmdbApiKey?.trim() ? { tmdbApiKey: tmdbApiKey.trim() } : {}),
    }),
  })
  await parseJson(res)
}

export async function addPerson(name: string, color: string): Promise<Person> {
  const res = await fetch('/api/people', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, color }),
  })
  return parseJson<Person>(res)
}

function personUrl(id: string): string {
  return `/api/people?id=${encodeURIComponent(id)}`
}

export async function updatePerson(id: string, patch: { name?: string; color?: string }): Promise<Person> {
  const res = await fetch(personUrl(id), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  })
  return parseJson<Person>(res)
}

export async function removePerson(id: string): Promise<void> {
  const res = await fetch(personUrl(id), { method: 'DELETE' })
  await parseJson(res)
}

export type AddPickInput = {
  wheelId: WheelId
  personId: string
  tmdbId: number
  title: string
  originalTitle?: string | null
  posterPath: string | null
  certification: string | null
  keywords: string[]
  watchProviders: AppState['entries'][number]['watchProviders']
  confirmUnrated?: boolean
  confirmTheme?: boolean
}

export async function addPick(input: AddPickInput): Promise<void> {
  const res = await fetch('/api/entries', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  await parseJson(res)
}

export type WatchedChange = {
  removedTitle: string | null
  restoredTitle: string | null
}

export async function setWatchedMovie(
  historyId: string,
  movie: {
    tmdbId: number
    title: string
    posterPath: string | null
    certification: string | null
    confirmUnrated?: boolean
  } | null,
): Promise<WatchedChange> {
  const res = await fetch(`/api/history?id=${encodeURIComponent(historyId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(movie ?? { clear: true }),
  })
  const data = await parseJson<{ ok: boolean; removedTitle: string | null; restoredTitle: string | null }>(res)
  return { removedTitle: data.removedTitle, restoredTitle: data.restoredTitle }
}

export async function spinWheel(wheelId: WheelId): Promise<SpinResult> {
  const res = await fetch('/api/spin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ wheelId }),
  })
  return parseJson<SpinResult>(res)
}

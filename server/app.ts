import { Hono, type Context } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { eq, and, isNull } from 'drizzle-orm'
import { wheelIdForDate } from '../shared/calendar.ts'
import { isAllowedRating, isBlockedRating, isMissingRating } from '../shared/ratings.ts'
import { isChristmasMovie, isHalloweenMovie } from '../shared/theme.ts'
import type {
  ApiErrorBody,
  AppState,
  HistoryRow,
  Person,
  SpinResult,
  WatchProviders,
  WheelEntry,
  WheelId,
} from '../shared/types.ts'
import { clearSession, passwordMatches, readSession, writeSession } from './auth.ts'
import { ensureSchema, getDb } from './db.ts'
import { entries, history, people, settings } from './schema.ts'
import { resolveTmdbApiKey, tmdbIsConfigured, tmdbKeyManagedByServer } from './tmdb-key.ts'
import { getMovieDetails, searchMovies } from './tmdb.ts'

const YEAR_MS = 365 * 24 * 60 * 60 * 1000

const WHEELS = new Set<WheelId>(['regular', 'halloween', 'christmas'])

function newId(): string {
  return crypto.randomUUID()
}

function normalizeTitle(title: string): string {
  return title.trim().toLowerCase().replace(/^the\s+/, '').replace(/\s+/g, ' ')
}

function sameMovie(tmdbId: number, title: string, otherId: number, otherTitle: string): boolean {
  if (tmdbId === otherId) return true
  const left = normalizeTitle(title)
  const right = normalizeTitle(otherTitle)
  return left.length > 0 && left === right
}

type Db = Awaited<ReturnType<typeof getDb>>

function rowBlocksMovie(
  row: typeof history.$inferSelect,
  tmdbId: number,
  title: string,
  since: number,
): 'picked' | 'watched' | null {
  const titleKey = normalizeTitle(title)
  const watchedSomethingElse =
    row.watchedTmdbId != null &&
    row.watchedTitle != null &&
    !sameMovie(row.tmdbId, row.title, row.watchedTmdbId, row.watchedTitle)
  // The wheel pick was not watched, so it can be nominated again.
  const picked =
    !watchedSomethingElse &&
    row.pickedAt >= since &&
    (row.tmdbId === tmdbId || normalizeTitle(row.title) === titleKey)
  const watchedAt = row.wonAt ?? row.pickedAt
  const watched =
    row.watchedTmdbId != null &&
    row.watchedTitle != null &&
    watchedAt >= since &&
    (row.watchedTmdbId === tmdbId || normalizeTitle(row.watchedTitle) === titleKey)
  if (picked) return 'picked'
  if (watched) return 'watched'
  return null
}

async function takeOffWheel(db: Db, wheelId: string, tmdbId: number, title: string): Promise<string | null> {
  const entryRows = await db.select().from(entries).where(eq(entries.wheelId, wheelId))
  const match = entryRows.find((row) => sameMovie(tmdbId, title, row.tmdbId, row.title))
  if (!match) return null
  await db.delete(entries).where(eq(entries.id, match.id))
  return match.title
}

async function putBackOnWheel(db: Db, wheelId: string, tmdbId: number, title: string): Promise<string | null> {
  const historyRows = await db.select().from(history).where(eq(history.wheelId, wheelId))
  const candidates = historyRows
    .filter((row) => row.wonAt == null && sameMovie(tmdbId, title, row.tmdbId, row.title))
    .sort((a, b) => b.pickedAt - a.pickedAt)

  const onWheel = await db.select().from(entries).where(eq(entries.wheelId, wheelId))
  if (onWheel.some((row) => sameMovie(tmdbId, title, row.tmdbId, row.title))) return null

  for (const nomination of candidates) {
    const latest = historyRows
      .filter((row) => row.personId === nomination.personId)
      .sort((a, b) => b.pickedAt - a.pickedAt)[0]
    // Only restore a pick that is still this person's current nomination.
    if (!latest || latest.id !== nomination.id) continue
    if (onWheel.some((row) => row.personId === nomination.personId)) continue

    await db.insert(entries).values({
      id: newId(),
      wheelId,
      personId: nomination.personId,
      tmdbId: nomination.tmdbId,
      title: nomination.title,
      posterPath: nomination.posterPath,
      certification: nomination.certification,
      watchProviders: null,
      addedAt: Date.now(),
    })
    return nomination.title
  }
  return null
}

function parseWheelId(value: unknown): WheelId {
  if (typeof value === 'string' && WHEELS.has(value as WheelId)) {
    return value as WheelId
  }
  return wheelIdForDate()
}

function parseProviders(raw: string | null): WatchProviders | null {
  if (!raw) return null
  try {
    return JSON.parse(raw) as WatchProviders
  } catch {
    return null
  }
}

function toPerson(row: typeof people.$inferSelect): Person {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    sortOrder: row.sortOrder,
  }
}

function toEntry(row: typeof entries.$inferSelect): WheelEntry {
  return {
    id: row.id,
    wheelId: row.wheelId as WheelId,
    personId: row.personId,
    tmdbId: row.tmdbId,
    title: row.title,
    posterPath: row.posterPath,
    certification: row.certification,
    watchProviders: parseProviders(row.watchProviders),
    addedAt: row.addedAt,
  }
}

function toHistory(row: typeof history.$inferSelect): HistoryRow {
  return {
    id: row.id,
    tmdbId: row.tmdbId,
    title: row.title,
    posterPath: row.posterPath,
    certification: row.certification,
    personId: row.personId,
    wheelId: row.wheelId as WheelId,
    pickedAt: row.pickedAt,
    wonAt: row.wonAt,
    watchedTmdbId: row.watchedTmdbId,
    watchedTitle: row.watchedTitle,
    watchedPosterPath: row.watchedPosterPath,
    watchedCertification: row.watchedCertification,
  }
}

function fail(status: 400 | 404 | 503, body: ApiErrorBody): never {
  throw new HTTPException(status, { message: JSON.stringify(body) })
}

const app = new Hono()

const OPEN_API = new Set(['/api/health', '/api/login', '/api/session', '/api/logout'])

app.use('/api/*', async (c, next) => {
  if (OPEN_API.has(c.req.path)) return next()
  if (!readSession(c)) {
    return c.json({ error: 'Enter the family password to continue.', code: 'UNAUTHORIZED' } satisfies ApiErrorBody, 401)
  }
  return next()
})

app.onError((err, c) => {
  if (err instanceof HTTPException) {
    try {
      const body = JSON.parse(err.message) as ApiErrorBody
      return c.json(body, err.status)
    } catch {
      return c.json({ error: err.message } satisfies ApiErrorBody, err.status)
    }
  }
  console.error(err)
  if (err instanceof Error && err.message.includes('TURSO_DATABASE_URL')) {
    return c.json({ error: err.message, code: 'DB' } satisfies ApiErrorBody, 503)
  }
  return c.json(
    { error: 'Something went wrong talking to the database.', code: 'DB' } satisfies ApiErrorBody,
    503,
  )
})

// Vercel only routes this catch-all for a single /api/* segment, same as /api/people/:id.
app.post('/api/login', async (c) => {
  const body = await c.req.json<{ password?: string }>().catch(() => ({ password: '' }))
  if (!passwordMatches(typeof body.password === 'string' ? body.password : '')) {
    return c.json({ error: 'That password is not right.', code: 'UNAUTHORIZED' } satisfies ApiErrorBody, 401)
  }
  writeSession(c)
  return c.json({ ok: true })
})

app.get('/api/session', (c) => {
  return c.json({ ok: readSession(c) })
})

app.post('/api/logout', (c) => {
  clearSession(c)
  return c.json({ ok: true })
})

app.get('/api/health', async (c) => {
  await ensureSchema()
  await (await getDb()).select().from(settings).limit(1)
  return c.json({ ok: true })
})

app.get('/api/state', async (c) => {
  await ensureSchema()
  const db = await getDb()
  const [settingRows, peopleRows, entryRows, historyRows] = await Promise.all([
    db.select().from(settings).where(eq(settings.id, 'default')),
    db.select().from(people),
    db.select().from(entries),
    db.select().from(history),
  ])
  const setting = settingRows[0]
  const state: AppState = {
    settings: {
      tmdbConfigured: await tmdbIsConfigured(db),
      tmdbKeyManagedByServer: tmdbKeyManagedByServer(),
      watchRegion: setting?.watchRegion ?? 'US',
    },
    people: peopleRows.map(toPerson).sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)),
    entries: entryRows.map(toEntry),
    history: historyRows.map(toHistory).sort((a, b) => b.pickedAt - a.pickedAt),
    calendarWheel: wheelIdForDate(),
  }
  return c.json(state)
})

app.put('/api/settings', async (c) => {
  await ensureSchema()
  const body = await c.req.json<{ tmdbApiKey?: string; watchRegion?: string }>()
  const db = await getDb()
  const patch: { watchRegion: string; tmdbApiKey?: string } = {
    watchRegion: (body.watchRegion ?? 'US').toUpperCase(),
  }
  if (!tmdbKeyManagedByServer()) {
    const nextKey = body.tmdbApiKey?.trim()
    if (nextKey) patch.tmdbApiKey = nextKey
  }
  await db.update(settings).set(patch).where(eq(settings.id, 'default'))
  return c.json({ ok: true })
})

// Single segment after /api/ so Vercel delivers these to api/[...path].js (same as /api/login).
app.get('/api/tmdb-search', async (c) => {
  await ensureSchema()
  const query = c.req.query('q')?.trim() ?? ''
  if (query.length < 2) {
    return c.json({ results: [] as Awaited<ReturnType<typeof searchMovies>> })
  }
  const db = await getDb()
  const apiKey = await resolveTmdbApiKey(db)
  if (!apiKey) {
    return c.json({ error: 'TMDB is not configured on the server.', code: 'INCOMPLETE' } satisfies ApiErrorBody, 503)
  }
  try {
    const results = await searchMovies(apiKey, query)
    return c.json({ results })
  } catch (err) {
    return c.json(
      { error: err instanceof Error ? err.message : 'TMDB search failed.' } satisfies ApiErrorBody,
      502,
    )
  }
})

app.get('/api/tmdb-details', async (c) => {
  await ensureSchema()
  const tmdbId = Number(c.req.query('id'))
  if (!Number.isFinite(tmdbId) || tmdbId <= 0) {
    return c.json({ error: 'Invalid movie id.' } satisfies ApiErrorBody, 400)
  }
  const db = await getDb()
  const [settingRows] = await Promise.all([db.select().from(settings).where(eq(settings.id, 'default'))])
  const region = (c.req.query('region')?.trim() || settingRows[0]?.watchRegion || 'US').toUpperCase()
  const apiKey = await resolveTmdbApiKey(db)
  if (!apiKey) {
    return c.json({ error: 'TMDB is not configured on the server.', code: 'INCOMPLETE' } satisfies ApiErrorBody, 503)
  }
  try {
    const details = await getMovieDetails(apiKey, tmdbId, region)
    return c.json(details)
  } catch (err) {
    return c.json(
      { error: err instanceof Error ? err.message : 'TMDB request failed.' } satisfies ApiErrorBody,
      502,
    )
  }
})

app.post('/api/people', async (c) => {
  await ensureSchema()
  const body = await c.req.json<{ name?: string; color?: string }>()
  const name = body.name?.trim()
  if (!name) fail(400, { error: 'Name is required.' })
  const color = body.color?.trim() || '#e74c3c'
  const db = await getDb()
  const existing = await db.select().from(people)
  const person: Person = {
    id: newId(),
    name,
    color,
    sortOrder: existing.length,
  }
  await db.insert(people).values(person)
  return c.json(person)
})

function personIdFrom(c: Context): string {
  return (c.req.param('id') || c.req.query('id') || '').trim()
}

async function updatePerson(c: Context) {
  await ensureSchema()
  const id = personIdFrom(c)
  if (!id) fail(400, { error: 'Person id is required.' })
  const body = await c.req.json<{ name?: string; color?: string }>()
  const db = await getDb()
  const patch: { name?: string; color?: string } = {}
  if (typeof body.name === 'string' && body.name.trim()) patch.name = body.name.trim()
  if (typeof body.color === 'string' && body.color.trim()) patch.color = body.color.trim()
  if (!patch.name && !patch.color) fail(400, { error: 'Nothing to update.' })
  await db.update(people).set(patch).where(eq(people.id, id))
  const rows = await db.select().from(people).where(eq(people.id, id))
  if (!rows[0]) fail(404, { error: 'Person not found.', code: 'NOT_FOUND' })
  return c.json(toPerson(rows[0]))
}

async function deletePerson(c: Context) {
  await ensureSchema()
  const id = personIdFrom(c)
  if (!id) fail(400, { error: 'Person id is required.' })
  const db = await getDb()
  const rows = await db.select().from(people).where(eq(people.id, id))
  if (!rows[0]) fail(404, { error: 'Person not found.', code: 'NOT_FOUND' })
  await db.delete(entries).where(eq(entries.personId, id))
  await db.delete(people).where(eq(people.id, id))
  return c.json({ ok: true })
}

// Vercel only routes this catch-all function for a single /api/* segment.
// /api/people/:id never reaches the app, so updates also accept ?id= on /api/people.
app.patch('/api/people', updatePerson)
app.patch('/api/people/:id', updatePerson)
app.delete('/api/people', deletePerson)
app.delete('/api/people/:id', deletePerson)

type AddEntryBody = {
  wheelId?: WheelId
  personId?: string
  tmdbId?: number
  title?: string
  originalTitle?: string | null
  posterPath?: string | null
  certification?: string | null
  keywords?: string[]
  watchProviders?: WatchProviders | null
  confirmUnrated?: boolean
  confirmTheme?: boolean
}

app.post('/api/entries', async (c) => {
  await ensureSchema()
  const body = await c.req.json<AddEntryBody>()
  const personId = body.personId
  const tmdbId = body.tmdbId
  const title = body.title?.trim()
  if (!personId || !tmdbId || !title) {
    fail(400, { error: 'Person, movie, and title are required.' })
  }

  const wheelId = parseWheelId(body.wheelId)
  const db = await getDb()
  const personRows = await db.select().from(people).where(eq(people.id, personId))
  const person = personRows[0]
  if (!person) fail(404, { error: 'Person not found.', code: 'NOT_FOUND' })

  if (isBlockedRating(body.certification ?? null)) {
    fail(400, {
      error: `${title} is rated ${body.certification}, which is above PG-13.`,
      code: 'RATING_BLOCKED',
      certification: body.certification ?? null,
    })
  }

  if (isMissingRating(body.certification ?? null) && !body.confirmUnrated) {
    fail(400, {
      error: `${title} has no US rating on file. Confirm if you still want to add it.`,
      code: 'RATING_MISSING',
      certification: body.certification ?? null,
    })
  }

  if (body.certification && !isMissingRating(body.certification) && !isAllowedRating(body.certification)) {
    fail(400, {
      error: `${title} is rated ${body.certification}, which is above PG-13.`,
      code: 'RATING_BLOCKED',
      certification: body.certification,
    })
  }

  const keywords = body.keywords ?? []
  if (wheelId === 'halloween' && !isHalloweenMovie(title, body.originalTitle, keywords) && !body.confirmTheme) {
    fail(400, {
      error: `${title} does not look like a Halloween movie.`,
      code: 'THEME',
      theme: 'halloween',
    })
  }
  if (wheelId === 'christmas' && !isChristmasMovie(title, body.originalTitle, keywords) && !body.confirmTheme) {
    fail(400, {
      error: `${title} does not look like a Christmas movie.`,
      code: 'THEME',
      theme: 'christmas',
    })
  }

  const since = Date.now() - YEAR_MS
  const historyRows = await db.select().from(history)
  const cooldown = historyRows
    .map((row) => ({ row, kind: rowBlocksMovie(row, tmdbId, title, since) }))
    .find((item) => item.kind)
  if (cooldown?.kind) {
    const picker = (await db.select().from(people).where(eq(people.id, cooldown.row.personId)))[0]
    const when = cooldown.kind === 'watched' ? (cooldown.row.wonAt ?? cooldown.row.pickedAt) : cooldown.row.pickedAt
    fail(400, {
      error:
        cooldown.kind === 'watched'
          ? `${title} was already watched in the last year.`
          : `${title} was already picked in the last year.`,
      code: 'COOLDOWN',
      personName: picker?.name ?? 'someone',
      pickedAt: when,
    })
  }

  const now = Date.now()
  const existing = await db
    .select()
    .from(entries)
    .where(and(eq(entries.wheelId, wheelId), eq(entries.personId, personId)))

  const watchJson = body.watchProviders ? JSON.stringify(body.watchProviders) : null

  if (existing[0]) {
    await db
      .update(entries)
      .set({
        tmdbId,
        title,
        posterPath: body.posterPath ?? null,
        certification: body.certification ?? null,
        watchProviders: watchJson,
        addedAt: now,
      })
      .where(eq(entries.id, existing[0].id))
  } else {
    await db.insert(entries).values({
      id: newId(),
      wheelId,
      personId,
      tmdbId,
      title,
      posterPath: body.posterPath ?? null,
      certification: body.certification ?? null,
      watchProviders: watchJson,
      addedAt: now,
    })
  }

  await db.insert(history).values({
    id: newId(),
    tmdbId,
    title,
    posterPath: body.posterPath ?? null,
    certification: body.certification ?? null,
    personId,
    wheelId,
    pickedAt: now,
    wonAt: null,
  })

  return c.json({ ok: true })
})

app.post('/api/spin', async (c) => {
  await ensureSchema()
  const body = (await c.req.json().catch(() => ({}))) as { wheelId?: WheelId }
  const wheelId = parseWheelId(body.wheelId)
  const db = await getDb()
  const [peopleRows, entryRows] = await Promise.all([
    db.select().from(people),
    db.select().from(entries).where(eq(entries.wheelId, wheelId)),
  ])

  if (peopleRows.length === 0) {
    fail(400, { error: 'Add at least one person before spinning.', code: 'INCOMPLETE' })
  }

  const missing = peopleRows.filter((person) => !entryRows.some((entry) => entry.personId === person.id))
  if (missing.length > 0) {
    fail(400, {
      error: `Everyone needs a movie first. Still waiting on ${missing.map((p) => p.name).join(', ')}.`,
      code: 'INCOMPLETE',
    })
  }

  const winnerRow = entryRows[Math.floor(Math.random() * entryRows.length)]
  if (!winnerRow) {
    fail(400, { error: 'The wheel is empty.', code: 'INCOMPLETE' })
  }

  const person = peopleRows.find((p) => p.id === winnerRow.personId)
  if (!person) fail(404, { error: 'Person not found.', code: 'NOT_FOUND' })

  const nomination = (
    await db
      .select()
      .from(history)
      .where(
        and(
          eq(history.tmdbId, winnerRow.tmdbId),
          eq(history.personId, winnerRow.personId),
          eq(history.wheelId, wheelId),
          isNull(history.wonAt),
        ),
      )
  ).sort((a, b) => b.pickedAt - a.pickedAt)[0]

  const now = Date.now()
  if (nomination) {
    await db.update(history).set({ wonAt: now }).where(eq(history.id, nomination.id))
  } else {
    await db.insert(history).values({
      id: newId(),
      tmdbId: winnerRow.tmdbId,
      title: winnerRow.title,
      posterPath: winnerRow.posterPath,
      certification: winnerRow.certification,
      personId: winnerRow.personId,
      wheelId,
      pickedAt: winnerRow.addedAt,
      wonAt: now,
    })
  }

  await db.delete(entries).where(eq(entries.id, winnerRow.id))

  const result: SpinResult = {
    entry: toEntry(winnerRow),
    person: toPerson(person),
  }
  return c.json(result)
})

function historyIdFrom(c: Context): string {
  return (c.req.param('id') || c.req.query('id') || '').trim()
}

type WatchedBody = {
  clear?: boolean
  tmdbId?: number
  title?: string
  posterPath?: string | null
  certification?: string | null
  confirmUnrated?: boolean
}

async function updateWatched(c: Context) {
  await ensureSchema()
  const id = historyIdFrom(c)
  if (!id) fail(400, { error: 'History id is required.' })
  const body = await c.req.json<WatchedBody>().catch(() => ({}) as WatchedBody)
  const db = await getDb()
  const rows = await db.select().from(history).where(eq(history.id, id))
  const row = rows[0]
  if (!row) fail(404, { error: 'That night was not found.', code: 'NOT_FOUND' })
  if (!row.wonAt) fail(400, { error: 'Only a movie the wheel landed on can be changed.' })

  const clearing =
    body.clear === true ||
    (typeof body.tmdbId === 'number' && sameMovie(body.tmdbId, body.title ?? '', row.tmdbId, row.title))

  let tmdbId = 0
  let title = ''
  let posterPath: string | null = null
  let certification: string | null = null

  if (!clearing) {
    tmdbId = body.tmdbId ?? 0
    title = body.title?.trim() ?? ''
    if (!tmdbId || !title) fail(400, { error: 'Choose the movie you actually watched.' })
    posterPath = body.posterPath ?? null
    certification = body.certification ?? null
    if (isBlockedRating(certification)) {
      fail(400, {
        error: `${title} is rated ${certification}, which is above PG-13.`,
        code: 'RATING_BLOCKED',
        certification,
      })
    }
    if (isMissingRating(certification) && !body.confirmUnrated) {
      fail(400, {
        error: `${title} has no US rating on file. Confirm if you still want to record it.`,
        code: 'RATING_MISSING',
        certification,
      })
    }
    if (certification && !isMissingRating(certification) && !isAllowedRating(certification)) {
      fail(400, {
        error: `${title} is rated ${certification}, which is above PG-13.`,
        code: 'RATING_BLOCKED',
        certification,
      })
    }
    if (row.watchedTmdbId === tmdbId) {
      return c.json({ ok: true, removedTitle: null, restoredTitle: null })
    }
  }

  let restoredTitle: string | null = null
  if (row.watchedTmdbId != null && row.watchedTitle) {
    restoredTitle = await putBackOnWheel(db, row.wheelId, row.watchedTmdbId, row.watchedTitle)
  }

  let removedTitle: string | null = null
  if (clearing) {
    await db
      .update(history)
      .set({
        watchedTmdbId: null,
        watchedTitle: null,
        watchedPosterPath: null,
        watchedCertification: null,
      })
      .where(eq(history.id, id))
  } else {
    removedTitle = await takeOffWheel(db, row.wheelId, tmdbId, title)
    await db
      .update(history)
      .set({
        watchedTmdbId: tmdbId,
        watchedTitle: title,
        watchedPosterPath: posterPath,
        watchedCertification: certification,
      })
      .where(eq(history.id, id))
  }

  return c.json({ ok: true, removedTitle, restoredTitle })
}

// Vercel only routes this catch-all for a single /api/* segment.
app.patch('/api/history', updateWatched)
app.patch('/api/history/:id', updateWatched)

export default app

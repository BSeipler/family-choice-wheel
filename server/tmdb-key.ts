import { eq } from 'drizzle-orm'
import type { getDb } from './db.ts'
import { settings } from './schema.ts'

type Db = Awaited<ReturnType<typeof getDb>>

export function tmdbKeyFromEnv(): string {
  return process.env.TMDB_API_KEY?.trim() ?? ''
}

export function tmdbKeyManagedByServer(): boolean {
  return tmdbKeyFromEnv().length > 0
}

export async function resolveTmdbApiKey(db: Db): Promise<string> {
  const env = tmdbKeyFromEnv()
  if (env) return env
  const rows = await db.select().from(settings).where(eq(settings.id, 'default'))
  return rows[0]?.tmdbApiKey?.trim() ?? ''
}

export async function tmdbIsConfigured(db: Db): Promise<boolean> {
  return (await resolveTmdbApiKey(db)).length > 0
}
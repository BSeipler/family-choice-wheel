import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import type { Client } from '@libsql/client'
import type { LibSQLDatabase } from 'drizzle-orm/libsql'
import { config } from 'dotenv'
import * as schema from './schema.ts'

config({ path: resolve(process.cwd(), '.env') })

let client: Client | undefined
let db: LibSQLDatabase<typeof schema> | undefined

function databaseUrl(): string {
  const url = process.env.TURSO_DATABASE_URL?.trim()
  if (process.env.VERCEL && (!url || url.startsWith('file:'))) {
    throw new Error('Set TURSO_DATABASE_URL to a hosted Turso database before using this app on Vercel.')
  }
  if (url) return url
  const filePath = resolve(process.cwd(), 'data/wheel.db')
  mkdirSync(dirname(filePath), { recursive: true })
  return `file:${filePath}`
}

async function connect(url: string): Promise<LibSQLDatabase<typeof schema>> {
  if (url.startsWith('file:')) {
    const { createClient } = await import('@libsql/client')
    const { drizzle } = await import('drizzle-orm/libsql')
    client = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN })
    return drizzle(client, { schema })
  }
  const { createClient } = await import('@libsql/client/http')
  const { drizzle } = await import('drizzle-orm/libsql/http')
  client = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN })
  return drizzle(client, { schema })
}

export async function getDb(): Promise<LibSQLDatabase<typeof schema>> {
  if (db) return db
  const url = databaseUrl()
  if (url.startsWith('file:')) {
    mkdirSync(dirname(url.slice('file:'.length)), { recursive: true })
  }
  db = await connect(url)
  return db
}

export function getClient(): Client {
  if (!client) throw new Error('Database client is not ready.')
  return client
}

export async function ensureSchema(): Promise<void> {
  await getDb()
  const sqlClient = getClient()
  await sqlClient.execute(`
    CREATE TABLE IF NOT EXISTS settings (
      id TEXT PRIMARY KEY,
      tmdb_api_key TEXT NOT NULL DEFAULT '',
      watch_region TEXT NOT NULL DEFAULT 'US'
    )
  `)
  await sqlClient.execute(`
    CREATE TABLE IF NOT EXISTS people (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      color TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0
    )
  `)
  await sqlClient.execute(`
    CREATE TABLE IF NOT EXISTS entries (
      id TEXT PRIMARY KEY,
      wheel_id TEXT NOT NULL,
      person_id TEXT NOT NULL,
      tmdb_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      poster_path TEXT,
      certification TEXT,
      watch_providers TEXT,
      added_at INTEGER NOT NULL
    )
  `)
  await sqlClient.execute(`
    CREATE TABLE IF NOT EXISTS history (
      id TEXT PRIMARY KEY,
      tmdb_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      poster_path TEXT,
      certification TEXT,
      person_id TEXT NOT NULL,
      wheel_id TEXT NOT NULL,
      picked_at INTEGER NOT NULL,
      won_at INTEGER,
      watched_tmdb_id INTEGER,
      watched_title TEXT,
      watched_poster_path TEXT,
      watched_certification TEXT
    )
  `)
  for (const statement of [
    'ALTER TABLE history ADD COLUMN watched_tmdb_id INTEGER',
    'ALTER TABLE history ADD COLUMN watched_title TEXT',
    'ALTER TABLE history ADD COLUMN watched_poster_path TEXT',
    'ALTER TABLE history ADD COLUMN watched_certification TEXT',
  ]) {
    try {
      await sqlClient.execute(statement)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      if (!/duplicate column|already exists/i.test(message)) throw err
    }
  }
  await sqlClient.execute(`
    INSERT OR IGNORE INTO settings (id, tmdb_api_key, watch_region)
    VALUES ('default', '', 'US')
  `)
}

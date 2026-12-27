var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// server/app.ts
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { eq as eq2, and, isNull } from "drizzle-orm";

// shared/calendar.ts
function wheelIdForDate(date = /* @__PURE__ */ new Date()) {
  const month = date.getMonth() + 1;
  if (month === 10) return "halloween";
  if (month === 12) return "christmas";
  return "regular";
}

// shared/ratings.ts
var ALLOWED = /* @__PURE__ */ new Set([
  "G",
  "PG",
  "PG-13",
  "TV-Y",
  "TV-Y7",
  "TV-G",
  "TV-PG",
  "TV-14",
  "PASSED",
  "APPROVED"
]);
var BLOCKED = /* @__PURE__ */ new Set(["R", "NC-17", "TV-MA", "X", "NC17", "18", "R18+", "R18"]);
var MISSING = /* @__PURE__ */ new Set(["", "NR", "UR", "UNRATED", "NOT RATED", "NOT-RATED", "N/A"]);
function normalizeCertification(value) {
  return (value ?? "").trim().toUpperCase().replace(/\s+/g, " ");
}
function isBlockedRating(value) {
  const cert = normalizeCertification(value);
  if (BLOCKED.has(cert)) return true;
  if (cert.startsWith("R ") || cert === "R") return true;
  if (cert.includes("NC-17") || cert.includes("TV-MA")) return true;
  return false;
}
function isAllowedRating(value) {
  const cert = normalizeCertification(value);
  if (!cert) return false;
  return ALLOWED.has(cert);
}
function isMissingRating(value) {
  const cert = normalizeCertification(value);
  return MISSING.has(cert) || cert.length === 0;
}

// shared/theme.ts
var HALLOWEEN_TITLE = /\b(halloween|hocus pocus|halloweentown|trick['’]? ?r['’]? ?treat|samhain|nightmare before christmas|goosebumps|hotel transylvania|monster house|\bcasper\b|beetlejuice|addams family|paranorman|corpse bride|coraline|the witches|ernest scared|twitches|scary stories to tell|hubie halloween|the halloween tree|coco'?s? halloween|over the garden wall)\b/i;
var CHRISTMAS_TITLE = /\b(christmas|x-?mas|krampus|nutcracker|\bnoel\b|nativity|nightmare before christmas|\belf\b|polar express|home alone|yuletide|\bscrooge\b|the grinch|\bklaus\b|jingle bell|white christmas|holiday inn|miracle on \d+|it's a wonderful life)\b/i;
var HALLOWEEN_KEYWORDS = [
  "halloween",
  "halloween party",
  "halloween costume",
  "trick or treat",
  "trick-or-treat",
  "trick-or-treating",
  "samhain",
  "jack-o'-lantern",
  "jack o lantern",
  "all hallows' eve",
  "all hallows eve",
  "halloweentown",
  "hocus pocus"
];
var CHRISTMAS_KEYWORDS = [
  "christmas",
  "christmas eve",
  "christmas party",
  "christmas tree",
  "christmastime",
  "santa claus",
  "santa",
  "secret santa",
  "xmas",
  "nativity",
  "krampus",
  "nutcracker",
  "north pole",
  "scrooge",
  "st. nicholas",
  "saint nicholas",
  "silent night",
  "white christmas",
  "yuletide",
  "father christmas"
];
function haystack(title, originalTitle, keywords) {
  return [title, originalTitle ?? "", ...keywords].join(" \n ").toLowerCase();
}
function isHalloweenMovie(title, originalTitle, keywords) {
  if (HALLOWEEN_TITLE.test(title) || originalTitle && HALLOWEEN_TITLE.test(originalTitle)) {
    return true;
  }
  const text2 = haystack(title, originalTitle, keywords);
  return HALLOWEEN_KEYWORDS.some((word) => text2.includes(word));
}
function isChristmasMovie(title, originalTitle, keywords) {
  if (CHRISTMAS_TITLE.test(title) || originalTitle && CHRISTMAS_TITLE.test(originalTitle)) {
    return true;
  }
  const text2 = haystack(title, originalTitle, keywords);
  return CHRISTMAS_KEYWORDS.some((word) => text2.includes(word));
}

// server/auth.ts
import { createHmac, timingSafeEqual } from "node:crypto";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
var PASSWORD = "Skaterboy1515!";
var COOKIE = "fcw_session";
var MAX_AGE_SEC = 60 * 60 * 24 * 30;
function sign(payload) {
  return createHmac("sha256", PASSWORD).update(payload).digest("base64url");
}
function safeEqual(a, b) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}
function passwordMatches(input) {
  return safeEqual(input, PASSWORD);
}
function sessionToken() {
  const exp = Date.now() + MAX_AGE_SEC * 1e3;
  const payload = String(exp);
  return `${payload}.${sign(payload)}`;
}
function sessionIsValid(token) {
  if (!token) return false;
  const dot = token.indexOf(".");
  if (dot <= 0) return false;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const exp = Number(payload);
  if (!Number.isFinite(exp) || exp < Date.now()) return false;
  return safeEqual(sig, sign(payload));
}
function cookieOptions(c) {
  return {
    path: "/",
    httpOnly: true,
    secure: c.req.url.startsWith("https:"),
    sameSite: "Lax",
    maxAge: MAX_AGE_SEC
  };
}
function readSession(c) {
  return sessionIsValid(getCookie(c, COOKIE));
}
function writeSession(c) {
  setCookie(c, COOKIE, sessionToken(), cookieOptions(c));
}
function clearSession(c) {
  deleteCookie(c, COOKIE, { path: "/" });
}

// server/db.ts
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { config } from "dotenv";

// server/schema.ts
var schema_exports = {};
__export(schema_exports, {
  entries: () => entries,
  history: () => history,
  people: () => people,
  settings: () => settings
});
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
var settings = sqliteTable("settings", {
  id: text("id").primaryKey(),
  tmdbApiKey: text("tmdb_api_key").notNull().default(""),
  watchRegion: text("watch_region").notNull().default("US")
});
var people = sqliteTable("people", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  color: text("color").notNull(),
  sortOrder: integer("sort_order").notNull().default(0)
});
var entries = sqliteTable("entries", {
  id: text("id").primaryKey(),
  wheelId: text("wheel_id").notNull(),
  personId: text("person_id").notNull(),
  tmdbId: integer("tmdb_id").notNull(),
  title: text("title").notNull(),
  posterPath: text("poster_path"),
  certification: text("certification"),
  watchProviders: text("watch_providers"),
  addedAt: integer("added_at").notNull()
});
var history = sqliteTable("history", {
  id: text("id").primaryKey(),
  tmdbId: integer("tmdb_id").notNull(),
  title: text("title").notNull(),
  posterPath: text("poster_path"),
  certification: text("certification"),
  personId: text("person_id").notNull(),
  wheelId: text("wheel_id").notNull(),
  pickedAt: integer("picked_at").notNull(),
  wonAt: integer("won_at"),
  watchedTmdbId: integer("watched_tmdb_id"),
  watchedTitle: text("watched_title"),
  watchedPosterPath: text("watched_poster_path"),
  watchedCertification: text("watched_certification")
});

// server/db.ts
config({ path: resolve(process.cwd(), ".env") });
var client;
var db;
function databaseUrl() {
  const url = process.env.TURSO_DATABASE_URL?.trim();
  if (process.env.VERCEL && (!url || url.startsWith("file:"))) {
    throw new Error("Set TURSO_DATABASE_URL to a hosted Turso database before using this app on Vercel.");
  }
  if (url) return url;
  const filePath = resolve(process.cwd(), "data/wheel.db");
  mkdirSync(dirname(filePath), { recursive: true });
  return `file:${filePath}`;
}
async function connect(url) {
  if (url.startsWith("file:")) {
    const { createClient: createClient2 } = await import("@libsql/client");
    const { drizzle: drizzle2 } = await import("drizzle-orm/libsql");
    client = createClient2({ url, authToken: process.env.TURSO_AUTH_TOKEN });
    return drizzle2(client, { schema: schema_exports });
  }
  const { createClient } = await import("@libsql/client/http");
  const { drizzle } = await import("drizzle-orm/libsql/http");
  client = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
  return drizzle(client, { schema: schema_exports });
}
async function getDb() {
  if (db) return db;
  const url = databaseUrl();
  if (url.startsWith("file:")) {
    mkdirSync(dirname(url.slice("file:".length)), { recursive: true });
  }
  db = await connect(url);
  return db;
}
function getClient() {
  if (!client) throw new Error("Database client is not ready.");
  return client;
}
async function ensureSchema() {
  await getDb();
  const sqlClient = getClient();
  await sqlClient.execute(`
    CREATE TABLE IF NOT EXISTS settings (
      id TEXT PRIMARY KEY,
      tmdb_api_key TEXT NOT NULL DEFAULT '',
      watch_region TEXT NOT NULL DEFAULT 'US'
    )
  `);
  await sqlClient.execute(`
    CREATE TABLE IF NOT EXISTS people (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      color TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0
    )
  `);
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
  `);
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
  `);
  for (const statement of [
    "ALTER TABLE history ADD COLUMN watched_tmdb_id INTEGER",
    "ALTER TABLE history ADD COLUMN watched_title TEXT",
    "ALTER TABLE history ADD COLUMN watched_poster_path TEXT",
    "ALTER TABLE history ADD COLUMN watched_certification TEXT"
  ]) {
    try {
      await sqlClient.execute(statement);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (!/duplicate column|already exists/i.test(message)) throw err;
    }
  }
  await sqlClient.execute(`
    INSERT OR IGNORE INTO settings (id, tmdb_api_key, watch_region)
    VALUES ('default', '', 'US')
  `);
}

// server/tmdb-key.ts
import { eq } from "drizzle-orm";
function tmdbKeyFromEnv() {
  return process.env.TMDB_API_KEY?.trim() ?? "";
}
function tmdbKeyManagedByServer() {
  return tmdbKeyFromEnv().length > 0;
}
async function resolveTmdbApiKey(db2) {
  const env = tmdbKeyFromEnv();
  if (env) return env;
  const rows = await db2.select().from(settings).where(eq(settings.id, "default"));
  return rows[0]?.tmdbApiKey?.trim() ?? "";
}
async function tmdbIsConfigured(db2) {
  return (await resolveTmdbApiKey(db2)).length > 0;
}

// server/tmdb.ts
var API = "https://api.themoviedb.org/3";
async function tmdb(apiKey, path, params = "") {
  const joiner = path.includes("?") || params.startsWith("?") ? "&" : "?";
  const url = `${API}${path}${joiner}api_key=${encodeURIComponent(apiKey)}${params ? `&${params}` : ""}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(res.status === 401 ? "TMDB API key looks invalid." : `TMDB request failed (${res.status})`);
  }
  return res.json();
}
var certCache = /* @__PURE__ */ new Map();
async function getCertification(apiKey, tmdbId) {
  if (certCache.has(tmdbId)) return certCache.get(tmdbId) ?? null;
  const data = await tmdb(apiKey, `/movie/${tmdbId}/release_dates`);
  const us = data.results.find((r) => r.iso_3166_1 === "US");
  const cert = us?.release_dates.map((d) => d.certification.trim()).find((value) => value.length > 0) ?? null;
  certCache.set(tmdbId, cert);
  return cert;
}
async function searchMovies(apiKey, query) {
  const data = await tmdb(
    apiKey,
    "/search/movie",
    `query=${encodeURIComponent(query)}&include_adult=false&language=en-US`
  );
  const top = data.results.filter((r) => !r.adult).slice(0, 8);
  const rated = await Promise.all(
    top.map(async (movie) => {
      const certification = await getCertification(apiKey, movie.id).catch(() => null);
      return {
        id: movie.id,
        title: movie.title,
        originalTitle: movie.original_title,
        year: movie.release_date?.slice(0, 4) ?? "",
        posterPath: movie.poster_path,
        overview: movie.overview,
        certification
      };
    })
  );
  return rated.filter((movie) => !isBlockedRating(movie.certification));
}
async function getKeywords(apiKey, tmdbId) {
  const data = await tmdb(apiKey, `/movie/${tmdbId}/keywords`);
  return data.keywords.map((k) => k.name);
}
function mapProviders(list) {
  if (!list) return [];
  const seen = /* @__PURE__ */ new Set();
  return list.filter((p) => {
    if (seen.has(p.provider_id)) return false;
    seen.add(p.provider_id);
    return true;
  }).map((p) => ({
    id: p.provider_id,
    name: p.provider_name,
    logoPath: p.logo_path
  }));
}
async function getWatchProviders(apiKey, tmdbId, region) {
  const data = await tmdb(apiKey, `/movie/${tmdbId}/watch/providers`);
  const country = data.results[region.toUpperCase()];
  return {
    link: country?.link ?? null,
    stream: mapProviders(country?.flatrate),
    rent: mapProviders(country?.rent),
    buy: mapProviders(country?.buy)
  };
}
async function getMovieDetails(apiKey, tmdbId, region) {
  const [keywords, watchProviders] = await Promise.all([
    getKeywords(apiKey, tmdbId),
    getWatchProviders(apiKey, tmdbId, region)
  ]);
  return { keywords, watchProviders };
}

// server/app.ts
var YEAR_MS = 365 * 24 * 60 * 60 * 1e3;
var WHEELS = /* @__PURE__ */ new Set(["regular", "halloween", "christmas"]);
function newId() {
  return crypto.randomUUID();
}
function normalizeTitle(title) {
  return title.trim().toLowerCase().replace(/^the\s+/, "").replace(/\s+/g, " ");
}
function sameMovie(tmdbId, title, otherId, otherTitle) {
  if (tmdbId === otherId) return true;
  const left = normalizeTitle(title);
  const right = normalizeTitle(otherTitle);
  return left.length > 0 && left === right;
}
function rowBlocksMovie(row, tmdbId, title, since) {
  const titleKey = normalizeTitle(title);
  const watchedSomethingElse = row.watchedTmdbId != null && row.watchedTitle != null && !sameMovie(row.tmdbId, row.title, row.watchedTmdbId, row.watchedTitle);
  const picked = !watchedSomethingElse && row.pickedAt >= since && (row.tmdbId === tmdbId || normalizeTitle(row.title) === titleKey);
  const watchedAt = row.wonAt ?? row.pickedAt;
  const watched = row.watchedTmdbId != null && row.watchedTitle != null && watchedAt >= since && (row.watchedTmdbId === tmdbId || normalizeTitle(row.watchedTitle) === titleKey);
  if (picked) return "picked";
  if (watched) return "watched";
  return null;
}
async function takeOffWheel(db2, wheelId, tmdbId, title) {
  const entryRows = await db2.select().from(entries).where(eq2(entries.wheelId, wheelId));
  const match = entryRows.find((row) => sameMovie(tmdbId, title, row.tmdbId, row.title));
  if (!match) return null;
  await db2.delete(entries).where(eq2(entries.id, match.id));
  return match.title;
}
async function putBackOnWheel(db2, wheelId, tmdbId, title) {
  const historyRows = await db2.select().from(history).where(eq2(history.wheelId, wheelId));
  const candidates = historyRows.filter((row) => row.wonAt == null && sameMovie(tmdbId, title, row.tmdbId, row.title)).sort((a, b) => b.pickedAt - a.pickedAt);
  const onWheel = await db2.select().from(entries).where(eq2(entries.wheelId, wheelId));
  if (onWheel.some((row) => sameMovie(tmdbId, title, row.tmdbId, row.title))) return null;
  for (const nomination of candidates) {
    const latest = historyRows.filter((row) => row.personId === nomination.personId).sort((a, b) => b.pickedAt - a.pickedAt)[0];
    if (!latest || latest.id !== nomination.id) continue;
    if (onWheel.some((row) => row.personId === nomination.personId)) continue;
    await db2.insert(entries).values({
      id: newId(),
      wheelId,
      personId: nomination.personId,
      tmdbId: nomination.tmdbId,
      title: nomination.title,
      posterPath: nomination.posterPath,
      certification: nomination.certification,
      watchProviders: null,
      addedAt: Date.now()
    });
    return nomination.title;
  }
  return null;
}
function parseWheelId(value) {
  if (typeof value === "string" && WHEELS.has(value)) {
    return value;
  }
  return wheelIdForDate();
}
function parseProviders(raw) {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
function toPerson(row) {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    sortOrder: row.sortOrder
  };
}
function toEntry(row) {
  return {
    id: row.id,
    wheelId: row.wheelId,
    personId: row.personId,
    tmdbId: row.tmdbId,
    title: row.title,
    posterPath: row.posterPath,
    certification: row.certification,
    watchProviders: parseProviders(row.watchProviders),
    addedAt: row.addedAt
  };
}
function toHistory(row) {
  return {
    id: row.id,
    tmdbId: row.tmdbId,
    title: row.title,
    posterPath: row.posterPath,
    certification: row.certification,
    personId: row.personId,
    wheelId: row.wheelId,
    pickedAt: row.pickedAt,
    wonAt: row.wonAt,
    watchedTmdbId: row.watchedTmdbId,
    watchedTitle: row.watchedTitle,
    watchedPosterPath: row.watchedPosterPath,
    watchedCertification: row.watchedCertification
  };
}
function fail(status, body) {
  throw new HTTPException(status, { message: JSON.stringify(body) });
}
var app = new Hono();
var OPEN_API = /* @__PURE__ */ new Set(["/api/health", "/api/login", "/api/session", "/api/logout"]);
app.use("/api/*", async (c, next) => {
  if (OPEN_API.has(c.req.path)) return next();
  if (!readSession(c)) {
    return c.json({ error: "Enter the family password to continue.", code: "UNAUTHORIZED" }, 401);
  }
  return next();
});
app.onError((err, c) => {
  if (err instanceof HTTPException) {
    try {
      const body = JSON.parse(err.message);
      return c.json(body, err.status);
    } catch {
      return c.json({ error: err.message }, err.status);
    }
  }
  console.error(err);
  if (err instanceof Error && err.message.includes("TURSO_DATABASE_URL")) {
    return c.json({ error: err.message, code: "DB" }, 503);
  }
  return c.json(
    { error: "Something went wrong talking to the database.", code: "DB" },
    503
  );
});
app.post("/api/login", async (c) => {
  const body = await c.req.json().catch(() => ({ password: "" }));
  if (!passwordMatches(typeof body.password === "string" ? body.password : "")) {
    return c.json({ error: "That password is not right.", code: "UNAUTHORIZED" }, 401);
  }
  writeSession(c);
  return c.json({ ok: true });
});
app.get("/api/session", (c) => {
  return c.json({ ok: readSession(c) });
});
app.post("/api/logout", (c) => {
  clearSession(c);
  return c.json({ ok: true });
});
app.get("/api/health", async (c) => {
  await ensureSchema();
  await (await getDb()).select().from(settings).limit(1);
  return c.json({ ok: true });
});
app.get("/api/state", async (c) => {
  await ensureSchema();
  const db2 = await getDb();
  const [settingRows, peopleRows, entryRows, historyRows] = await Promise.all([
    db2.select().from(settings).where(eq2(settings.id, "default")),
    db2.select().from(people),
    db2.select().from(entries),
    db2.select().from(history)
  ]);
  const setting = settingRows[0];
  const state = {
    settings: {
      tmdbConfigured: await tmdbIsConfigured(db2),
      tmdbKeyManagedByServer: tmdbKeyManagedByServer(),
      watchRegion: setting?.watchRegion ?? "US"
    },
    people: peopleRows.map(toPerson).sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)),
    entries: entryRows.map(toEntry),
    history: historyRows.map(toHistory).sort((a, b) => b.pickedAt - a.pickedAt),
    calendarWheel: wheelIdForDate()
  };
  return c.json(state);
});
app.put("/api/settings", async (c) => {
  await ensureSchema();
  const body = await c.req.json();
  const db2 = await getDb();
  const patch = {
    watchRegion: (body.watchRegion ?? "US").toUpperCase()
  };
  if (!tmdbKeyManagedByServer()) {
    const nextKey = body.tmdbApiKey?.trim();
    if (nextKey) patch.tmdbApiKey = nextKey;
  }
  await db2.update(settings).set(patch).where(eq2(settings.id, "default"));
  return c.json({ ok: true });
});
app.get("/api/tmdb/search", async (c) => {
  await ensureSchema();
  const query = c.req.query("q")?.trim() ?? "";
  if (query.length < 2) {
    return c.json({ results: [] });
  }
  const db2 = await getDb();
  const apiKey = await resolveTmdbApiKey(db2);
  if (!apiKey) {
    return c.json({ error: "TMDB is not configured on the server.", code: "INCOMPLETE" }, 503);
  }
  try {
    const results = await searchMovies(apiKey, query);
    return c.json({ results });
  } catch (err) {
    return c.json(
      { error: err instanceof Error ? err.message : "TMDB search failed." },
      502
    );
  }
});
app.get("/api/tmdb/movie/:id/details", async (c) => {
  await ensureSchema();
  const tmdbId = Number(c.req.param("id"));
  if (!Number.isFinite(tmdbId) || tmdbId <= 0) {
    return c.json({ error: "Invalid movie id." }, 400);
  }
  const db2 = await getDb();
  const [settingRows] = await Promise.all([db2.select().from(settings).where(eq2(settings.id, "default"))]);
  const region = (c.req.query("region")?.trim() || settingRows[0]?.watchRegion || "US").toUpperCase();
  const apiKey = await resolveTmdbApiKey(db2);
  if (!apiKey) {
    return c.json({ error: "TMDB is not configured on the server.", code: "INCOMPLETE" }, 503);
  }
  try {
    const details = await getMovieDetails(apiKey, tmdbId, region);
    return c.json(details);
  } catch (err) {
    return c.json(
      { error: err instanceof Error ? err.message : "TMDB request failed." },
      502
    );
  }
});
app.post("/api/people", async (c) => {
  await ensureSchema();
  const body = await c.req.json();
  const name = body.name?.trim();
  if (!name) fail(400, { error: "Name is required." });
  const color = body.color?.trim() || "#e74c3c";
  const db2 = await getDb();
  const existing = await db2.select().from(people);
  const person = {
    id: newId(),
    name,
    color,
    sortOrder: existing.length
  };
  await db2.insert(people).values(person);
  return c.json(person);
});
function personIdFrom(c) {
  return (c.req.param("id") || c.req.query("id") || "").trim();
}
async function updatePerson(c) {
  await ensureSchema();
  const id = personIdFrom(c);
  if (!id) fail(400, { error: "Person id is required." });
  const body = await c.req.json();
  const db2 = await getDb();
  const patch = {};
  if (typeof body.name === "string" && body.name.trim()) patch.name = body.name.trim();
  if (typeof body.color === "string" && body.color.trim()) patch.color = body.color.trim();
  if (!patch.name && !patch.color) fail(400, { error: "Nothing to update." });
  await db2.update(people).set(patch).where(eq2(people.id, id));
  const rows = await db2.select().from(people).where(eq2(people.id, id));
  if (!rows[0]) fail(404, { error: "Person not found.", code: "NOT_FOUND" });
  return c.json(toPerson(rows[0]));
}
async function deletePerson(c) {
  await ensureSchema();
  const id = personIdFrom(c);
  if (!id) fail(400, { error: "Person id is required." });
  const db2 = await getDb();
  const rows = await db2.select().from(people).where(eq2(people.id, id));
  if (!rows[0]) fail(404, { error: "Person not found.", code: "NOT_FOUND" });
  await db2.delete(entries).where(eq2(entries.personId, id));
  await db2.delete(people).where(eq2(people.id, id));
  return c.json({ ok: true });
}
app.patch("/api/people", updatePerson);
app.patch("/api/people/:id", updatePerson);
app.delete("/api/people", deletePerson);
app.delete("/api/people/:id", deletePerson);
app.post("/api/entries", async (c) => {
  await ensureSchema();
  const body = await c.req.json();
  const personId = body.personId;
  const tmdbId = body.tmdbId;
  const title = body.title?.trim();
  if (!personId || !tmdbId || !title) {
    fail(400, { error: "Person, movie, and title are required." });
  }
  const wheelId = parseWheelId(body.wheelId);
  const db2 = await getDb();
  const personRows = await db2.select().from(people).where(eq2(people.id, personId));
  const person = personRows[0];
  if (!person) fail(404, { error: "Person not found.", code: "NOT_FOUND" });
  if (isBlockedRating(body.certification ?? null)) {
    fail(400, {
      error: `${title} is rated ${body.certification}, which is above PG-13.`,
      code: "RATING_BLOCKED",
      certification: body.certification ?? null
    });
  }
  if (isMissingRating(body.certification ?? null) && !body.confirmUnrated) {
    fail(400, {
      error: `${title} has no US rating on file. Confirm if you still want to add it.`,
      code: "RATING_MISSING",
      certification: body.certification ?? null
    });
  }
  if (body.certification && !isMissingRating(body.certification) && !isAllowedRating(body.certification)) {
    fail(400, {
      error: `${title} is rated ${body.certification}, which is above PG-13.`,
      code: "RATING_BLOCKED",
      certification: body.certification
    });
  }
  const keywords = body.keywords ?? [];
  if (wheelId === "halloween" && !isHalloweenMovie(title, body.originalTitle, keywords) && !body.confirmTheme) {
    fail(400, {
      error: `${title} does not look like a Halloween movie.`,
      code: "THEME",
      theme: "halloween"
    });
  }
  if (wheelId === "christmas" && !isChristmasMovie(title, body.originalTitle, keywords) && !body.confirmTheme) {
    fail(400, {
      error: `${title} does not look like a Christmas movie.`,
      code: "THEME",
      theme: "christmas"
    });
  }
  const since = Date.now() - YEAR_MS;
  const historyRows = await db2.select().from(history);
  const cooldown = historyRows.map((row) => ({ row, kind: rowBlocksMovie(row, tmdbId, title, since) })).find((item) => item.kind);
  if (cooldown?.kind) {
    const picker = (await db2.select().from(people).where(eq2(people.id, cooldown.row.personId)))[0];
    const when = cooldown.kind === "watched" ? cooldown.row.wonAt ?? cooldown.row.pickedAt : cooldown.row.pickedAt;
    fail(400, {
      error: cooldown.kind === "watched" ? `${title} was already watched in the last year.` : `${title} was already picked in the last year.`,
      code: "COOLDOWN",
      personName: picker?.name ?? "someone",
      pickedAt: when
    });
  }
  const now = Date.now();
  const existing = await db2.select().from(entries).where(and(eq2(entries.wheelId, wheelId), eq2(entries.personId, personId)));
  const watchJson = body.watchProviders ? JSON.stringify(body.watchProviders) : null;
  if (existing[0]) {
    await db2.update(entries).set({
      tmdbId,
      title,
      posterPath: body.posterPath ?? null,
      certification: body.certification ?? null,
      watchProviders: watchJson,
      addedAt: now
    }).where(eq2(entries.id, existing[0].id));
  } else {
    await db2.insert(entries).values({
      id: newId(),
      wheelId,
      personId,
      tmdbId,
      title,
      posterPath: body.posterPath ?? null,
      certification: body.certification ?? null,
      watchProviders: watchJson,
      addedAt: now
    });
  }
  await db2.insert(history).values({
    id: newId(),
    tmdbId,
    title,
    posterPath: body.posterPath ?? null,
    certification: body.certification ?? null,
    personId,
    wheelId,
    pickedAt: now,
    wonAt: null
  });
  return c.json({ ok: true });
});
app.post("/api/spin", async (c) => {
  await ensureSchema();
  const body = await c.req.json().catch(() => ({}));
  const wheelId = parseWheelId(body.wheelId);
  const db2 = await getDb();
  const [peopleRows, entryRows] = await Promise.all([
    db2.select().from(people),
    db2.select().from(entries).where(eq2(entries.wheelId, wheelId))
  ]);
  if (peopleRows.length === 0) {
    fail(400, { error: "Add at least one person before spinning.", code: "INCOMPLETE" });
  }
  const missing = peopleRows.filter((person2) => !entryRows.some((entry) => entry.personId === person2.id));
  if (missing.length > 0) {
    fail(400, {
      error: `Everyone needs a movie first. Still waiting on ${missing.map((p) => p.name).join(", ")}.`,
      code: "INCOMPLETE"
    });
  }
  const winnerRow = entryRows[Math.floor(Math.random() * entryRows.length)];
  if (!winnerRow) {
    fail(400, { error: "The wheel is empty.", code: "INCOMPLETE" });
  }
  const person = peopleRows.find((p) => p.id === winnerRow.personId);
  if (!person) fail(404, { error: "Person not found.", code: "NOT_FOUND" });
  const nomination = (await db2.select().from(history).where(
    and(
      eq2(history.tmdbId, winnerRow.tmdbId),
      eq2(history.personId, winnerRow.personId),
      eq2(history.wheelId, wheelId),
      isNull(history.wonAt)
    )
  )).sort((a, b) => b.pickedAt - a.pickedAt)[0];
  const now = Date.now();
  if (nomination) {
    await db2.update(history).set({ wonAt: now }).where(eq2(history.id, nomination.id));
  } else {
    await db2.insert(history).values({
      id: newId(),
      tmdbId: winnerRow.tmdbId,
      title: winnerRow.title,
      posterPath: winnerRow.posterPath,
      certification: winnerRow.certification,
      personId: winnerRow.personId,
      wheelId,
      pickedAt: winnerRow.addedAt,
      wonAt: now
    });
  }
  await db2.delete(entries).where(eq2(entries.id, winnerRow.id));
  const result = {
    entry: toEntry(winnerRow),
    person: toPerson(person)
  };
  return c.json(result);
});
function historyIdFrom(c) {
  return (c.req.param("id") || c.req.query("id") || "").trim();
}
async function updateWatched(c) {
  await ensureSchema();
  const id = historyIdFrom(c);
  if (!id) fail(400, { error: "History id is required." });
  const body = await c.req.json().catch(() => ({}));
  const db2 = await getDb();
  const rows = await db2.select().from(history).where(eq2(history.id, id));
  const row = rows[0];
  if (!row) fail(404, { error: "That night was not found.", code: "NOT_FOUND" });
  if (!row.wonAt) fail(400, { error: "Only a movie the wheel landed on can be changed." });
  const clearing = body.clear === true || typeof body.tmdbId === "number" && sameMovie(body.tmdbId, body.title ?? "", row.tmdbId, row.title);
  let tmdbId = 0;
  let title = "";
  let posterPath = null;
  let certification = null;
  if (!clearing) {
    tmdbId = body.tmdbId ?? 0;
    title = body.title?.trim() ?? "";
    if (!tmdbId || !title) fail(400, { error: "Choose the movie you actually watched." });
    posterPath = body.posterPath ?? null;
    certification = body.certification ?? null;
    if (isBlockedRating(certification)) {
      fail(400, {
        error: `${title} is rated ${certification}, which is above PG-13.`,
        code: "RATING_BLOCKED",
        certification
      });
    }
    if (isMissingRating(certification) && !body.confirmUnrated) {
      fail(400, {
        error: `${title} has no US rating on file. Confirm if you still want to record it.`,
        code: "RATING_MISSING",
        certification
      });
    }
    if (certification && !isMissingRating(certification) && !isAllowedRating(certification)) {
      fail(400, {
        error: `${title} is rated ${certification}, which is above PG-13.`,
        code: "RATING_BLOCKED",
        certification
      });
    }
    if (row.watchedTmdbId === tmdbId) {
      return c.json({ ok: true, removedTitle: null, restoredTitle: null });
    }
  }
  let restoredTitle = null;
  if (row.watchedTmdbId != null && row.watchedTitle) {
    restoredTitle = await putBackOnWheel(db2, row.wheelId, row.watchedTmdbId, row.watchedTitle);
  }
  let removedTitle = null;
  if (clearing) {
    await db2.update(history).set({
      watchedTmdbId: null,
      watchedTitle: null,
      watchedPosterPath: null,
      watchedCertification: null
    }).where(eq2(history.id, id));
  } else {
    removedTitle = await takeOffWheel(db2, row.wheelId, tmdbId, title);
    await db2.update(history).set({
      watchedTmdbId: tmdbId,
      watchedTitle: title,
      watchedPosterPath: posterPath,
      watchedCertification: certification
    }).where(eq2(history.id, id));
  }
  return c.json({ ok: true, removedTitle, restoredTitle });
}
app.patch("/api/history", updateWatched);
app.patch("/api/history/:id", updateWatched);
var app_default = app;

// server/vercel.ts
var vercel_default = {
  fetch(request) {
    return app_default.fetch(request);
  }
};
export {
  vercel_default as default
};

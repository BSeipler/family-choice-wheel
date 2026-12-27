import { useEffect, useState } from 'react'
import { isMissingRating } from '../../shared/ratings.ts'
import { isApiError, setWatchedMovie, type WatchedChange } from '../api.ts'
import { posterUrl, ratingLabel, searchMovies, type SearchMovie } from '../tmdb.ts'

type Props = {
  historyId: string
  tmdbConfigured: boolean
  onCancel: () => void
  onSaved: (change: WatchedChange) => Promise<void>
}

export function WatchedEditor({ historyId, tmdbConfigured, onCancel, onSaved }: Props) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchMovie[]>([])
  const [searching, setSearching] = useState(false)
  const [selected, setSelected] = useState<SearchMovie | null>(null)
  const [confirmUnrated, setConfirmUnrated] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const trimmed = query.trim()
    if (!tmdbConfigured || trimmed.length < 2) return
    let cancelled = false
    const handle = window.setTimeout(() => {
      setSearching(true)
      searchMovies(trimmed)
        .then((movies) => {
          if (!cancelled) setResults(movies)
        })
        .catch((err: unknown) => {
          if (!cancelled) setMessage(err instanceof Error ? err.message : 'Search failed')
        })
        .finally(() => {
          if (!cancelled) setSearching(false)
        })
    }, 300)
    return () => {
      cancelled = true
      window.clearTimeout(handle)
    }
  }, [tmdbConfigured, query])

  const unrated = selected ? isMissingRating(selected.certification) : false
  const visibleResults = !tmdbConfigured || query.trim().length < 2 ? [] : results

  async function save() {
    if (!selected) return
    setBusy(true)
    setMessage(null)
    try {
      const change = await setWatchedMovie(historyId, {
        tmdbId: selected.id,
        title: selected.title,
        posterPath: selected.posterPath,
        certification: selected.certification,
        confirmUnrated: confirmUnrated || undefined,
      })
      await onSaved(change)
    } catch (err) {
      if (isApiError(err)) {
        setMessage(err.body.error)
        if (err.body.code === 'RATING_MISSING') setConfirmUnrated(false)
      } else {
        setMessage(err instanceof Error ? err.message : 'Could not update what you watched')
      }
    } finally {
      setBusy(false)
    }
  }

  if (!tmdbConfigured) {
    return <p className="muted">Add a TMDB API key in Family & Settings to search for the movie you watched.</p>
  }

  return (
    <div className="watched-editor">
      <p className="muted">Search for the movie you ended up watching. If it is still on the wheel, that pick comes off.</p>
      {!selected && (
        <label className="grow">
          Movie you watched
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rudolph, Frosty…"
            autoFocus
          />
        </label>
      )}
      {searching && query.trim().length >= 2 && <p className="muted">Searching…</p>}
      {visibleResults.length > 0 && !selected && (
        <ul className="search-results">
          {visibleResults.map((movie) => (
            <li key={movie.id}>
              <button type="button" onClick={() => {
                setSelected(movie)
                setConfirmUnrated(false)
                setMessage(null)
              }}>
                {movie.posterPath ? (
                  <img src={posterUrl(movie.posterPath, 'w92') ?? ''} alt="" />
                ) : (
                  <span className="poster-fallback" />
                )}
                <span>
                  <strong>{movie.title}</strong>
                  <em>
                    {movie.year}
                    {movie.certification ? ` · ${ratingLabel(movie.certification)}` : ''}
                  </em>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {selected && (
        <div className="selected-movie">
          {selected.posterPath && <img src={posterUrl(selected.posterPath, 'w185') ?? ''} alt="" />}
          <div>
            <h3>
              {selected.title}{' '}
              <small>
                {selected.year} · {ratingLabel(selected.certification)}
              </small>
            </h3>
            {unrated && (
              <label className="confirm">
                <input
                  type="checkbox"
                  checked={confirmUnrated}
                  onChange={(e) => setConfirmUnrated(e.target.checked)}
                />
                No US rating on file. Record it anyway.
              </label>
            )}
            <div className="selected-actions">
              <button type="button" className="primary" disabled={busy || (unrated && !confirmUnrated)} onClick={() => void save()}>
                {busy ? 'Saving…' : 'This is what we watched'}
              </button>
              <button type="button" className="ghost" disabled={busy} onClick={() => setSelected(null)}>
                Back
              </button>
            </div>
          </div>
        </div>
      )}
      {message && <p className="error">{message}</p>}
      <button type="button" className="ghost" disabled={busy} onClick={onCancel}>
        Cancel
      </button>
    </div>
  )
}

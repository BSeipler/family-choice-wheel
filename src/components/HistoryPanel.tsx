import { useState } from 'react'
import type { HistoryRow, Person } from '../../shared/types.ts'
import { isApiError, setWatchedMovie, type WatchedChange } from '../api.ts'
import { posterUrl, ratingLabel } from '../tmdb.ts'
import { WatchedEditor } from './WatchedEditor.tsx'

type Props = {
  history: HistoryRow[]
  people: Person[]
  tmdbConfigured: boolean
  onChanged: () => Promise<void>
}

function watchedOf(row: HistoryRow): { title: string; posterPath: string | null; certification: string | null } {
  if (row.watchedTitle) {
    return {
      title: row.watchedTitle,
      posterPath: row.watchedPosterPath,
      certification: row.watchedCertification,
    }
  }
  return { title: row.title, posterPath: row.posterPath, certification: row.certification }
}

function wheelDiffered(row: HistoryRow): boolean {
  return row.watchedTmdbId != null && row.watchedTmdbId !== row.tmdbId
}

function changeNote(change: WatchedChange): string | null {
  const parts: string[] = []
  if (change.restoredTitle) parts.push(`${change.restoredTitle} is back on the wheel.`)
  if (change.removedTitle) parts.push(`${change.removedTitle} came off the wheel so it won't be spun again.`)
  return parts.length > 0 ? parts.join(' ') : null
}

export function HistoryPanel({ history, people, tmdbConfigured, onChanged }: Props) {
  const wins = history.filter((row) => row.wonAt).sort((a, b) => (b.wonAt ?? 0) - (a.wonAt ?? 0))
  const [editingId, setEditingId] = useState<string | null>(null)
  const [revertingId, setRevertingId] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function applyChange(change: WatchedChange) {
    setEditingId(null)
    setNotice(changeNote(change))
    setError(null)
    await onChanged()
  }

  async function revertToWheelPick(row: HistoryRow) {
    setRevertingId(row.id)
    setError(null)
    try {
      const change = await setWatchedMovie(row.id, null)
      await applyChange(change)
    } catch (err) {
      setError(isApiError(err) ? err.body.error : err instanceof Error ? err.message : 'Could not update that night')
    } finally {
      setRevertingId(null)
    }
  }

  if (wins.length === 0) {
    return <p className="muted">No Friday night winners yet. Spin the wheel to start a history.</p>
  }

  return (
    <>
      {notice && <p className="muted">{notice}</p>}
      {error && <p className="error">{error}</p>}
      <ul className="history-list">
        {wins.map((row) => {
          const person = people.find((p) => p.id === row.personId)
          const date = new Date(row.wonAt ?? row.pickedAt)
          const watched = watchedOf(row)
          const changed = wheelDiffered(row)
          const editing = editingId === row.id
          return (
            <li key={row.id}>
              {watched.posterPath ? (
                <img
                  src={posterUrl(watched.posterPath, 'w92') ?? ''}
                  alt=""
                  onError={(e) => {
                    e.currentTarget.style.display = 'none'
                  }}
                />
              ) : (
                <span className="poster-fallback" />
              )}
              <div className="history-main">
                <strong>{watched.title}</strong>
                <p className="muted">
                  {date.toLocaleDateString(undefined, {
                    weekday: 'short',
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  })}
                  {person ? ` · ${person.name}` : ''}
                  {watched.certification ? ` · ${ratingLabel(watched.certification)}` : ''}
                </p>
                {changed && <p className="muted watched-note">Wheel landed on {row.title}</p>}
              </div>
              {editing ? (
                <WatchedEditor
                  historyId={row.id}
                  tmdbConfigured={tmdbConfigured}
                  onCancel={() => setEditingId(null)}
                  onSaved={applyChange}
                />
              ) : (
                <div className="history-actions">
                  <button type="button" className="ghost" onClick={() => {
                    setEditingId(row.id)
                    setNotice(null)
                    setError(null)
                  }}>
                    {changed ? 'Change what we watched' : 'We watched something else'}
                  </button>
                  {changed && (
                    <button
                      type="button"
                      className="ghost"
                      disabled={revertingId === row.id}
                      onClick={() => void revertToWheelPick(row)}
                    >
                      {revertingId === row.id ? 'Saving…' : 'Use the wheel pick'}
                    </button>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </>
  )
}

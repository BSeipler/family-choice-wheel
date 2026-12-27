import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { Person, Settings } from '../../shared/types.ts'
import { addPerson, removePerson, saveSettings, updatePerson } from '../api.ts'

const COLORS = ['#c94c4c', '#3d7ea6', '#3c9d6e', '#d4a017', '#7b5ea7', '#d46a2e', '#2aa3a3', '#d45d8d']

type Props = {
  people: Person[]
  settings: Settings
  onChange: () => Promise<void>
}

function colorInputValue(value: string): string {
  const match = /^#([0-9a-f]{6})$/i.exec(value.trim())
  return match ? `#${match[1].toLowerCase()}` : '#c94c4c'
}

function MemberColor({
  person,
  onChange,
}: {
  person: Person
  onChange: () => Promise<void>
}) {
  const [color, setColor] = useState(() => colorInputValue(person.color))
  const desired = useRef(color)
  const latest = useRef(0)
  const timer = useRef<number | null>(null)

  useEffect(() => {
    if (colorInputValue(person.color) === desired.current) setColor(desired.current)
  }, [person.color])

  useEffect(() => {
    return () => {
      if (timer.current) window.clearTimeout(timer.current)
    }
  }, [])

  return (
    <input
      type="color"
      value={color}
      aria-label={`${person.name} color`}
      onChange={(e) => {
        const next = colorInputValue(e.target.value)
        desired.current = next
        setColor(next)
        if (timer.current) window.clearTimeout(timer.current)
        timer.current = window.setTimeout(() => {
          const token = ++latest.current
          void updatePerson(person.id, { color: next })
            .then(async (saved) => {
              if (token !== latest.current) return
              desired.current = colorInputValue(saved.color)
              await onChange()
            })
            .catch(() => {
              if (token !== latest.current) return
              desired.current = colorInputValue(person.color)
              setColor(desired.current)
            })
        }, 200)
      }}
    />
  )
}

export function SettingsPanel({ people, settings, onChange }: Props) {
  const [name, setName] = useState('')
  const [color, setColor] = useState(COLORS[people.length % COLORS.length])
  const [apiKeyDraft, setApiKeyDraft] = useState('')
  const [region, setRegion] = useState(settings.watchRegion || 'US')
  const [status, setStatus] = useState<string | null>(null)

  async function onAdd(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    await addPerson(name.trim(), color)
    setName('')
    setColor(COLORS[(people.length + 1) % COLORS.length])
    await onChange()
  }

  async function onSaveKey(e: FormEvent) {
    e.preventDefault()
    const replacingKey = apiKeyDraft.trim().length > 0
    await saveSettings(region.trim().toUpperCase() || 'US', apiKeyDraft)
    setApiKeyDraft('')
    setStatus(
      settings.tmdbKeyManagedByServer
        ? 'Saved watch region.'
        : replacingKey
          ? 'Saved. Movie search will use the new key.'
          : 'Saved watch region.',
    )
    await onChange()
  }

  return (
    <div className="settings">
      <section>
        <h3>Family</h3>
        <p className="muted">Each person gets a color. Their slice on the wheel always uses it.</p>
        <ul className="people-admin">
          {people.map((person) => (
            <li key={person.id}>
              <MemberColor person={person} onChange={onChange} />
              <input
                defaultValue={person.name}
                onBlur={(e) => {
                  const next = e.target.value.trim()
                  if (next && next !== person.name) void updatePerson(person.id, { name: next }).then(onChange)
                }}
              />
              <button
                type="button"
                className="ghost danger"
                onClick={() => {
                  if (window.confirm(`Remove ${person.name} from the wheel?`)) {
                    void removePerson(person.id).then(onChange)
                  }
                }}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
        <form className="inline-form" onSubmit={(e) => void onAdd(e)}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" />
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} aria-label="Color" />
          <button type="submit" className="primary">
            Add person
          </button>
        </form>
      </section>

      <section>
        <h3>TMDB</h3>
        <p className="muted">
          Free key from{' '}
          <a href="https://www.themoviedb.org/settings/api" target="_blank" rel="noreferrer">
            themoviedb.org
          </a>
          . Needed for search, posters, ratings, and streaming links.
        </p>
        {settings.tmdbConfigured && (
          <p className="ok">
            {settings.tmdbKeyManagedByServer
              ? 'TMDB is configured on the server (TMDB_API_KEY).'
              : 'A TMDB API key is saved on the server.'}
          </p>
        )}
        <form className="stack-form" onSubmit={(e) => void onSaveKey(e)}>
          {!settings.tmdbKeyManagedByServer && (
            <label>
              API key
              <input
                type="password"
                value={apiKeyDraft}
                onChange={(e) => setApiKeyDraft(e.target.value)}
                placeholder={settings.tmdbConfigured ? 'Enter a new key to replace the saved one' : 'Paste your TMDB key'}
                autoComplete="off"
              />
            </label>
          )}
          <label>
            Watch region
            <input value={region} onChange={(e) => setRegion(e.target.value)} maxLength={2} />
          </label>
          <button type="submit" className="primary">
            Save
          </button>
        </form>
        {status && <p className="ok">{status}</p>}
      </section>
    </div>
  )
}

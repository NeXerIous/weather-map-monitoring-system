import { useEffect, useRef, useState } from 'react'
import { searchPlaces } from '../api/weather.js'

const SEARCH_DEBOUNCE_MS = 300
const MIN_QUERY_LENGTH = 2

export default function SearchBox({ onSelect }) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [searchStatus, setSearchStatus] = useState('idle')
  const [open, setOpen] = useState(false)
  const abortRef = useRef(null)
  const containerRef = useRef(null)

  const handleQueryChange = (value) => {
    setQuery(value)

    if (value.trim().length < MIN_QUERY_LENGTH) {
      abortRef.current?.abort()
      setResults([])
      setSearchStatus('idle')
      setOpen(false)
    }
  }

  useEffect(() => {
    const trimmed = query.trim()

    if (trimmed.length < MIN_QUERY_LENGTH) return

    const timer = setTimeout(async () => {
      abortRef.current?.abort()

      const controller = new AbortController()
      abortRef.current = controller
      setSearchStatus('loading')

      try {
        const places = await searchPlaces(trimmed, controller.signal)

        if (controller.signal.aborted) return

        setResults(places)
        setSearchStatus('ready')
        setOpen(true)
      } catch (searchError) {
        if (searchError.name === 'AbortError') return

        setResults([])
        setSearchStatus('error')
        setOpen(true)
      }
    }, SEARCH_DEBOUNCE_MS)

    return () => clearTimeout(timer)
  }, [query])

  useEffect(() => {
    const handlePointerDown = (event) => {
      if (!containerRef.current?.contains(event.target)) setOpen(false)
    }

    document.addEventListener('mousedown', handlePointerDown)

    return () => document.removeEventListener('mousedown', handlePointerDown)
  }, [])

  const pick = (place) => {
    setOpen(false)
    setQuery('')
    setResults([])
    setSearchStatus('idle')
    onSelect(place)
  }

  return (
    <div className="search-box" ref={containerRef}>
      <div className="search-field">
        <span className="search-icon" aria-hidden="true">🔍</span>
        <input
          className="search-input"
          type="text"
          placeholder="Поиск города…"
          value={query}
          onChange={(event) => handleQueryChange(event.target.value)}
          onFocus={() => {
            if (results.length > 0) setOpen(true)
          }}
          aria-label="Поиск города"
          autoComplete="off"
        />
        {searchStatus === 'loading' && <span className="search-spinner" aria-label="Ищем" />}
      </div>

      {open && (
        <ul className="search-results" role="listbox" aria-label="Результаты поиска">
          {searchStatus === 'error' && <li className="search-note is-error">Поиск недоступен</li>}
          {searchStatus === 'ready' && results.length === 0 && (
            <li className="search-note">Ничего не найдено</li>
          )}
          {results.map((place) => (
            <li key={place.externalId}>
              <button
                className="search-result"
                type="button"
                onClick={() => pick(place)}
              >
                <strong>{place.name}</strong>
                <small>{[place.admin1, place.country].filter(Boolean).join(', ') || '—'}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

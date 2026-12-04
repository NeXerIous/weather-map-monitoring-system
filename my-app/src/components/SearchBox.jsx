import { useEffect, useId, useRef, useState } from 'react'
import { searchPlaces } from '../api/weather.js'
import './MapControls.css'

const SEARCH_DEBOUNCE_MS = 300
const MIN_QUERY_LENGTH = 2

export default function SearchBox({ disabled, open, onOpenChange, onSelect, inputRef }) {
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState(null)
  const [activeIndex, setActiveIndex] = useState(-1)
  const containerRef = useRef(null)
  const scrollToActive = useRef(false)
  const defaultInputRef = useRef(null)
  const searchInputRef = inputRef ?? defaultInputRef
  const resultsId = useId()
  const searchTerm = query.trim()
  const searchStatus = search?.term === searchTerm ? search : null
  const results = searchStatus?.places ?? []

  useEffect(() => {
    if (!open || searchTerm.length < MIN_QUERY_LENGTH || searchStatus) return

    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const places = await searchPlaces(searchTerm, controller.signal)
        if (!controller.signal.aborted) setSearch({ term: searchTerm, places })
      } catch {
        if (!controller.signal.aborted) setSearch({ term: searchTerm, error: true })
      }
    }, SEARCH_DEBOUNCE_MS)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [open, searchStatus, searchTerm])

  useEffect(() => {
    if (!open || !scrollToActive.current) return

    scrollToActive.current = false
    document.getElementById(`${resultsId}-${activeIndex}`)?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex, open, resultsId])

  useEffect(() => {
    function closeOutside(event) {
      if (!containerRef.current?.contains(event.target)) onOpenChange(false)
    }

    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [onOpenChange])

  function updateQuery(value) {
    setQuery(value)
    if (value.trim() !== searchTerm) setSearch(null)
    setActiveIndex(-1)
    onOpenChange(value.trim().length >= MIN_QUERY_LENGTH)
  }

  function pick(place) {
    if (window.matchMedia('(pointer: coarse)').matches) searchInputRef.current?.blur()
    else searchInputRef.current?.focus()
    updateQuery('')
    onSelect(place)
  }

  function closeOnBlur(event) {
    if (!event.currentTarget.contains(event.relatedTarget)) onOpenChange(false)
  }

  function closeOnEscape(event) {
    if (!open || event.key !== 'Escape' || event.nativeEvent.isComposing) return

    event.preventDefault()
    searchInputRef.current?.focus()
    onOpenChange(false)
  }

  function retry() {
    searchInputRef.current?.focus()
    setSearch(null)
  }

  function handleKeys(event) {
    if (event.nativeEvent.isComposing) return
    if (!results.length) return

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      scrollToActive.current = true
      onOpenChange(true)
      const direction = event.key === 'ArrowDown' ? 1 : -1
      setActiveIndex((index) => {
        if (index < 0) return direction > 0 ? 0 : results.length - 1
        return (index + direction + results.length) % results.length
      })
    } else if (event.key === 'Enter' && open) {
      event.preventDefault()
      pick(results[activeIndex] ?? results[0])
    }
  }

  return (
    <div className="search-box" ref={containerRef} onBlur={closeOnBlur} onKeyDown={closeOnEscape}>
      <div className="search-field">
        <svg viewBox="0 0 24 24" className="search-icon" aria-hidden="true">
          <circle cx="10.8" cy="10.8" r="6.3" />
          <path d="m15.4 15.4 4.1 4.1" />
        </svg>
        <input
          ref={searchInputRef}
          className="search-input"
          type="text"
          placeholder="Найти город"
          disabled={disabled}
          value={query}
          onChange={(event) => updateQuery(event.target.value)}
          onFocus={() => onOpenChange(searchTerm.length >= MIN_QUERY_LENGTH)}
          onKeyDown={handleKeys}
          role="combobox"
          aria-label="Найти город"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={open ? resultsId : undefined}
          aria-activedescendant={open && results[activeIndex] ? `${resultsId}-${activeIndex}` : undefined}
          autoComplete="off"
        />
        {query && (
          <button
            className="search-clear"
            type="button"
            aria-label="Очистить поиск"
            onClick={() => {
              searchInputRef.current?.focus()
              updateQuery('')
            }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17" /></svg>
          </button>
        )}
      </div>

      {open && (
        <div className="search-results">
          {!searchStatus && <div className="search-note" role="status">Ищем города…</div>}
          {searchStatus?.error && (
            <div className="search-note is-error">
              <span role="status">Поиск недоступен</span>
              <button
                type="button"
                className="search-retry"
                onMouseDown={(event) => event.preventDefault()}
                onClick={retry}
              >
                Повторить поиск
              </button>
            </div>
          )}
          {searchStatus && !searchStatus.error && results.length === 0 && (
            <div className="search-note" role="status">Города не найдены</div>
          )}
          <ul className="search-options" id={resultsId} role="listbox" aria-label="Результаты поиска">
            {results.map((place, index) => {
              const region = [place.admin1, place.country].filter(Boolean).join(', ')
              return (
                <li key={place.externalId} role="presentation">
                  <button
                    type="button"
                    className="search-result"
                    id={`${resultsId}-${index}`}
                    role="option"
                    aria-selected={index === activeIndex}
                    tabIndex={-1}
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseMove={() => setActiveIndex(index)}
                    onClick={() => pick(place)}
                  >
                    <strong>{place.name}</strong>
                    {region && <small>{region}</small>}
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}

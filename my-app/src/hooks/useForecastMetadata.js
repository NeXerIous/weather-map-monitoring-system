import { useEffect, useState } from 'react'
import { ApiError, request } from '../api/client.js'

export function useForecastMetadata(path, refreshIntervalMs = 60_000) {
  const [state, setState] = useState({ ready: false, data: null })

  useEffect(() => {
    const controller = new AbortController()
    let timer

    async function load() {
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(8000)])
        const data = await request(path, { signal, cache: 'no-cache' })
        if (!controller.signal.aborted) setState({ ready: true, data })
      } catch (error) {
        if (controller.signal.aborted) return

        setState((previous) => ({
          ready: true,
          data: error instanceof ApiError && error.status === 404 ? null : previous.data,
        }))
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, refreshIntervalMs)
      }
    }

    load()

    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [path, refreshIntervalMs])

  return state
}

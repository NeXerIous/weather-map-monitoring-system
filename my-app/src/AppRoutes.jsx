import { lazy, Suspense } from 'react'

const WeatherHome = lazy(() => import('./weather-home/WeatherHome.jsx'))
const WeatherMap = lazy(() => import('./App.jsx'))
const homeHref = import.meta.env.BASE_URL

export default function AppRoutes() {
  const isHome = window.location.pathname === homeHref

  return (
    <Suspense>
      {isHome ? <WeatherHome mapHref={`${homeHref}map`} /> : <WeatherMap />}
    </Suspense>
  )
}

const WORLD_BOUNDS = [[-180, -85], [180, 85]]
const CITY_ZOOM = 10
const MAP_MARGIN = 14
const MIN_VISIBLE_HEIGHT = 96

function panelIsAtBottom(panel) {
  return getComputedStyle(panel).alignSelf === 'end'
}

function getVisibleMapPadding(map, panel) {
  const mapRect = map.getContainer().getBoundingClientRect()
  const panelRect = panel.getBoundingClientRect()
  if (panelIsAtBottom(panel)) {
    return {
      top: MAP_MARGIN,
      right: MAP_MARGIN,
      bottom: Math.min(mapRect.bottom - panelRect.top + MAP_MARGIN, mapRect.height - MAP_MARGIN - MIN_VISIBLE_HEIGHT),
      left: MAP_MARGIN,
    }
  }

  const dockRect = panel.parentElement.querySelector('.forecast-dock')?.getBoundingClientRect()
  const dockHeight = dockRect?.height ? mapRect.bottom - dockRect.top : 0
  const panelOnSide = panelRect.width < mapRect.width / 2
  const panelHeight = panelOnSide ? 0 : panelRect.bottom - mapRect.top
  const bottom = dockHeight + MAP_MARGIN

  return {
    top: Math.max(MAP_MARGIN, Math.min(panelHeight + MAP_MARGIN, mapRect.height - bottom - MIN_VISIBLE_HEIGHT)),
    right: panelOnSide ? mapRect.right - panelRect.left + MAP_MARGIN : MAP_MARGIN,
    bottom,
    left: MAP_MARGIN,
  }
}

export function revealLocationAbovePanel(map, panel, coordinates) {
  if (panel.hidden || !panelIsAtBottom(panel)) return

  const mapTop = map.getContainer().getBoundingClientRect().top
  const panelTop = panel.getBoundingClientRect().top - mapTop
  const marker = map.project(coordinates)
  if (marker.y < panelTop - MAP_MARGIN) return

  // Сохранить масштаб карты и поднять маркер в видимую часть над панелью.
  map.panBy([0, marker.y - panelTop / 2], { duration: 250 })
}

export function navigateToLocation(map, panel, scope, coordinates, country) {
  const padding = getVisibleMapPadding(map, panel)
  const bounds = scope === 'world'
    ? WORLD_BOUNDS
    : scope === 'country' ? country.bounds : [coordinates, coordinates]

  const maxZoom = scope === 'place' ? CITY_ZOOM : map.getMaxZoom()
  map.fitBounds(bounds, { padding, maxZoom, pitch: 0 })
}

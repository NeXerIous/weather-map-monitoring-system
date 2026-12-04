const WORLD_BOUNDS = [[-180, -85], [180, 85]]
const CITY_ZOOM = 10
const MAP_MARGIN = 14
const MIN_VISIBLE_HEIGHT = 96

function getVisibleMapPadding(map, panel) {
  const mapRect = map.getContainer().getBoundingClientRect()
  const panelRect = panel.getBoundingClientRect()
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

export function navigateToLocation(map, panel, scope, coordinates, country) {
  const padding = getVisibleMapPadding(map, panel)
  const bounds = scope === 'world'
    ? WORLD_BOUNDS
    : scope === 'country' ? country.bounds : [coordinates, coordinates]

  const maxZoom = scope === 'place' ? CITY_ZOOM : map.getMaxZoom()
  map.fitBounds(bounds, { padding, maxZoom, pitch: 0 })
}

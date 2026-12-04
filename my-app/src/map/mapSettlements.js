// Liberty уже выбирает, какие населённые пункты видны на данном масштабе.
const SETTLEMENT_LABEL_LAYERS = ['label_city_capital', 'label_city', 'label_town', 'label_village']
const SETTLEMENT_DOT_ICON = 'circle_11_black'
const CLICK_RADIUS = 6

export function prepareSettlementLayers(map) {
  const layers = SETTLEMENT_LABEL_LAYERS.filter((layerId) => map.getLayer(layerId))

  if (map.hasImage(SETTLEMENT_DOT_ICON)) {
    for (const layerId of layers) {
      // В Liberty значок исчезает при приближении. Оставляем его рядом с названием.
      map.setLayoutProperty(layerId, 'icon-image', SETTLEMENT_DOT_ICON)
    }
  }

  return layers
}

export function findSettlementAt(map, screenPoint, layers) {
  if (layers.length === 0) return null

  const { x, y } = screenPoint
  const clickArea = [
    [x - CLICK_RADIUS, y - CLICK_RADIUS],
    [x + CLICK_RADIUS, y + CLICK_RADIUS],
  ]

  for (const feature of map.queryRenderedFeatures(clickArea, { layers })) {
    if (feature.geometry.type !== 'Point') continue

    const names = feature.properties
    const name = names['name:ru'] || names.name || names['name:nonlatin'] || names.name_en
    if (name) return { name, coordinates: feature.geometry.coordinates }
  }

  return null
}

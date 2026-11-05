import { colorForValue } from './colorScale.js'

const FIELD_SIZE = 128

// Рисует гладкое поле параметра на canvas: билинейная интерполяция сетки
// точек /forecast/grid, цвет — по шкале слоя. Canvas потом отдаётся
// MapLibre как canvas-source (WebGL сам сглаживает при растяжении).
// Возвращает bbox, которым покрыто поле, или null если данных мало.
export function renderWeatherField(canvas, geojson, layerDef) {
  const ctx = canvas.getContext('2d')
  const features = geojson?.features || []

  if (features.length === 0) {
    canvas.width = 1
    canvas.height = 1
    ctx.clearRect(0, 0, 1, 1)

    return null
  }

  // восстанавливаем регулярную сетку: ключи округлённых координат
  const lonKeys = []
  const latKeys = []
  const values = new Map()

  for (const feature of features) {
    const [lon, lat] = feature.geometry.coordinates
    const lonKey = lon.toFixed(3)
    const latKey = lat.toFixed(3)
    const key = `${latKey}|${lonKey}`
    const value = feature.properties?.[layerDef.property]

    if (!Number.isFinite(value) || values.has(key)) continue

    if (!lonKeys.includes(lonKey)) lonKeys.push(lonKey)
    if (!latKeys.includes(latKey)) latKeys.push(latKey)
    values.set(key, value)
  }

  if (lonKeys.length < 2 || latKeys.length < 2) return null

  // север — сверху: широты по убыванию
  lonKeys.sort((a, b) => parseFloat(a) - parseFloat(b))
  latKeys.sort((a, b) => parseFloat(b) - parseFloat(a))

  canvas.width = FIELD_SIZE
  canvas.height = FIELD_SIZE
  const image = ctx.createImageData(FIELD_SIZE, FIELD_SIZE)
  const data = image.data
  const maxCol = lonKeys.length - 1
  const maxRow = latKeys.length - 1

  let pixel = 0

  for (let py = 0; py < FIELD_SIZE; py += 1) {
    const fy = (py / (FIELD_SIZE - 1)) * maxRow
    const row = Math.min(Math.floor(fy), maxRow - 1)
    const ty = fy - row

    for (let px = 0; px < FIELD_SIZE; px += 1) {
      const fx = (px / (FIELD_SIZE - 1)) * maxCol
      const col = Math.min(Math.floor(fx), maxCol - 1)
      const tx = fx - col

      const topLeft = values.get(`${latKeys[row]}|${lonKeys[col]}`)
      const topRight = values.get(`${latKeys[row]}|${lonKeys[col + 1]}`)
      const bottomLeft = values.get(`${latKeys[row + 1]}|${lonKeys[col]}`)
      const bottomRight = values.get(`${latKeys[row + 1]}|${lonKeys[col + 1]}`)

      const value = (topLeft * (1 - tx) + topRight * tx) * (1 - ty)
        + (bottomLeft * (1 - tx) + bottomRight * tx) * ty
      const [r, g, b] = colorForValue(layerDef.stops, value)

      data[pixel] = r
      data[pixel + 1] = g
      data[pixel + 2] = b
      data[pixel + 3] = 255
      pixel += 4
    }
  }

  ctx.putImageData(image, 0, 0)

  const lats = latKeys.map(parseFloat)
  const lons = lonKeys.map(parseFloat)
  const minLat = Math.min(...lats)
  const maxLat = Math.max(...lats)
  const minLon = Math.min(...lons)
  const maxLon = Math.max(...lons)

  // поле покрывает центры ячеек: расширяем до границ вьюпорта на пол-ячейки
  const latStep = lats.length > 1 ? Math.abs(lats[0] - lats[1]) : 0
  const lonStep = lons.length > 1 ? Math.abs(lons[1] - lons[0]) : 0

  return {
    south: minLat - latStep / 2,
    north: maxLat + latStep / 2,
    west: minLon - lonStep / 2,
    east: maxLon + lonStep / 2,
  }
}

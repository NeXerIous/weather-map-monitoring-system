// Natural Earth 1:50m Admin 0 Countries, v5.1.2 (public domain).
// https://github.com/nvkelso/natural-earth-vector/blob/v5.1.2/geojson/ne_50m_admin_0_countries.geojson
// Mapshaper 0.8.17 retained 27% of the points for lookup; bounds use the original outlines.
// Coordinates are [longitude, latitude]. Bounds can end past 180° for countries crossing the date line.
const regionNames = new Intl.DisplayNames(['ru'], { type: 'region' })
const WEB_MERCATOR_LIMIT = 85.051129

function isInsideRing(ring, longitude, latitude) {
  let inside = false

  // A horizontal ray from the point crosses the ring an odd number of times when inside.
  for (let index = 1; index < ring.length; index += 1) {
    const [startX, startY] = ring[index - 1]
    const [endX, endY] = ring[index]
    if ((startY > latitude) === (endY > latitude)) continue

    const intersection = startX + (endX - startX) * (latitude - startY) / (endY - startY)
    if (intersection > longitude) inside = !inside
  }

  return inside
}

function containsPoint(country, longitude, latitude) {
  const [[west, south], [east, north]] = country.bounds
  const longitudeInBounds = longitude < west ? longitude + 360 : longitude
  if (longitudeInBounds > east || latitude < south || latitude > north) return false

  return country.polygons.some(([outline, ...holes]) => (
    isInsideRing(outline, longitude, latitude)
    && !holes.some((hole) => isInsideRing(hole, longitude, latitude))
  ))
}

export async function resolveCountry(coordinates, countryCode) {
  const { default: countries } = await import('./countryShapes.json')
  const code = typeof countryCode === 'string' ? countryCode.trim().toUpperCase() : null
  let country = code ? countries.find((entry) => entry.code === code) : undefined

  if (!country && Array.isArray(coordinates) && coordinates.length === 2 && coordinates.every(Number.isFinite)) {
    const [longitude, latitude] = coordinates
    const wrappedLongitude = ((longitude + 180) % 360 + 360) % 360 - 180
    country = countries.find((entry) => containsPoint(entry, wrappedLongitude, latitude))
  }

  if (!country) return null

  return {
    code: country.code,
    name: country.code ? regionNames.of(country.code) : country.name,
    bounds: country.bounds.map(([longitude, latitude]) => [
      longitude,
      Math.max(-WEB_MERCATOR_LIMIT, Math.min(WEB_MERCATOR_LIMIT, latitude)),
    ]),
  }
}

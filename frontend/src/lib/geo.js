// Lightweight geometry helpers for GeoJSON polygons (EPSG:4326).

const EARTH_RADIUS_M = 6371008.8

// Mean radius method for polygon area (sufficient precision for AOI display).
export function polygonAreaKm2(polygon) {
  const ring = polygon?.coordinates?.[0]
  if (!ring || ring.length < 4) return 0
  let area = 0
  for (let i = 0; i < ring.length - 1; i++) {
    const [lng1, lat1] = ring[i]
    const [lng2, lat2] = ring[i + 1]
    const x1 = toRad(lng1) * Math.cos(toRad(lat1))
    const y1 = toRad(lat1)
    const x2 = toRad(lng2) * Math.cos(toRad(lat2))
    const y2 = toRad(lat2)
    area += x1 * y2 - x2 * y1
  }
  return Math.abs((area / 2) * EARTH_RADIUS_M * EARTH_RADIUS_M) / 1e6
}

export function polygonPerimeterKm(polygon) {
  const ring = polygon?.coordinates?.[0]
  if (!ring || ring.length < 2) return 0
  let perim = 0
  for (let i = 0; i < ring.length - 1; i++) {
    perim += haversineKm(ring[i], ring[i + 1])
  }
  return perim
}

export function polygonBounds(polygon) {
  const ring = polygon?.coordinates?.[0]
  if (!ring || ring.length === 0) return null
  let minLng = Infinity
  let minLat = Infinity
  let maxLng = -Infinity
  let maxLat = -Infinity
  ring.forEach(([lng, lat]) => {
    if (lng < minLng) minLng = lng
    if (lng > maxLng) maxLng = lng
    if (lat < minLat) minLat = lat
    if (lat > maxLat) maxLat = lat
  })
  return { minLng, minLat, maxLng, maxLat }
}

export function polygonCenter(polygon) {
  const b = polygonBounds(polygon)
  if (!b) return null
  return { lng: (b.minLng + b.maxLng) / 2, lat: (b.minLat + b.maxLat) / 2 }
}

export function polygonVertexCount(polygon) {
  return polygon?.coordinates?.[0]?.length - 1 || 0
}

export function haversineKm(a, b) {
  const R = EARTH_RADIUS_M / 1000
  const dLat = toRad(b[1] - a[1])
  const dLng = toRad(b[0] - a[0])
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(s))
}

function toRad(deg) {
  return (deg * Math.PI) / 180
}

// Generic feature from geojson -> maplibre bbox for fitting.
export function geoToBbox(geometry) {
  const b = polygonBounds(geometry)
  if (!b) return undefined
  return [[b.minLng, b.minLat], [b.maxLng, b.maxLat]]
}

export function formatArea(km2) {
  if (km2 >= 1) return `${km2.toLocaleString(undefined, { maximumFractionDigits: 2 })} km²`
  return `${(km2 * 1_000_000).toLocaleString(undefined, { maximumFractionDigits: 0 })} m²`
}

export function formatMeters(m) {
  if (m >= 1000) return `${(m / 1000).toLocaleString(undefined, { maximumFractionDigits: 2 })} km`
  return `${Math.round(m).toLocaleString()} m`
}

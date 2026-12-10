// Milton, Brisbane: where the sun is right now, and what the weather's doing.

export const MILTON = { lat: -27.4705, lon: 152.9997, tz: 'Australia/Brisbane' }

const rad = Math.PI / 180
// Sun elevation and azimuth (degrees; azimuth clockwise from north) for a
// moment and place. A standard low-precision solar position, good to a
// fraction of a degree, which is plenty for a sky.
export function sunPosition(date = new Date(), lat = MILTON.lat, lon = MILTON.lon) {
  const d = date.getTime() / 86400000 + 2440587.5 - 2451545.0
  const g = ((357.529 + 0.98560028 * d) % 360) * rad
  const q = (280.459 + 0.98564736 * d) % 360
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad
  const e = (23.439 - 0.00000036 * d) * rad
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L))
  const dec = Math.asin(Math.sin(e) * Math.sin(L))
  const gmst = ((18.697374558 + 24.06570982441908 * d) % 24 + 24) % 24
  const ha = (gmst * 15 + lon) * rad - ra
  const la = lat * rad
  const el = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha))
  const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(la) - Math.sin(la) * Math.cos(ha))
  return { el: el / rad, az: ((az / rad) + 360) % 360 }
}

export function miltonTime(date = new Date()) {
  return new Intl.DateTimeFormat('en-AU', { timeZone: MILTON.tz, hour: 'numeric', minute: '2-digit', hour12: true }).format(date).replace(' ', ' ')
}

// WMO weather codes, folded into what the sky needs to know.
export function describeCode(code) {
  if (code == null) return { label: '', kind: 'clear' }
  if (code === 0) return { label: 'clear', kind: 'clear' }
  if (code <= 2) return { label: 'a few clouds', kind: 'partly' }
  if (code === 3) return { label: 'overcast', kind: 'cloudy' }
  if (code === 45 || code === 48) return { label: 'foggy', kind: 'fog' }
  if (code >= 51 && code <= 57) return { label: 'drizzle', kind: 'rain' }
  if (code >= 61 && code <= 67) return { label: 'rain', kind: 'rain' }
  if (code >= 80 && code <= 82) return { label: 'showers', kind: 'rain' }
  if (code >= 95) return { label: 'storms', kind: 'storm' }
  return { label: 'cloudy', kind: 'cloudy' }
}

// Live weather from Open-Meteo (free, no key). Returns null when it can't be
// reached: the sky then follows the clock alone.
export async function fetchWeather() {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${MILTON.lat}&longitude=${MILTON.lon}` +
    '&current=temperature_2m,weather_code,cloud_cover,precipitation,wind_speed_10m&timezone=Australia%2FBrisbane'
  try {
    const ctl = new AbortController()
    const timer = setTimeout(() => ctl.abort(), 6000)
    const r = await fetch(url, { signal: ctl.signal })
    clearTimeout(timer)
    if (!r.ok) return null
    const c = (await r.json()).current
    return { temp: c.temperature_2m, code: c.weather_code, cloud: c.cloud_cover / 100, rain: c.precipitation, wind: c.wind_speed_10m }
  } catch { return null }
}

// For previewing: #rain, #storm, #cloudy, #fog, #clear, #night, #dawn,
// #noon, #dusk, or joined, like #night-rain.
export function hashOverride() {
  const words = location.hash.replace('#', '').toLowerCase().split('-').filter(Boolean)
  const o = {}
  const times = { dawn: 6.1, morning: 9, noon: 12.5, afternoon: 15.5, dusk: 18.4, night: 22 }
  const wx = { clear: 0, rain: 61, storm: 95, cloudy: 3, fog: 45, partly: 2, showers: 80 }
  for (const w of words) {
    if (w in times) o.hour = times[w]
    if (w in wx) o.code = wx[w]
  }
  return o
}

// A moment in Brisbane at a given local hour today (Brisbane is UTC+10, no daylight saving).
export function brisbaneAt(hour) {
  const now = new Date()
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: MILTON.tz }).format(now)
  const h = Math.floor(hour), m = Math.round((hour - h) * 60)
  return new Date(`${ymd}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00+10:00`)
}

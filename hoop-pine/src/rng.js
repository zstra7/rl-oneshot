// Small deterministic helpers: the same seed always grows the same tree.
export function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// A stable hash of a 3D point, so a shared vertex is nudged the same way
// in every triangle it belongs to (no cracks in flat-shaded blobs).
export function hash3(x, y, z) {
  let h = Math.imul(Math.round(x * 1000) | 0, 73856093) ^
    Math.imul(Math.round(y * 1000) | 0, 19349663) ^
    Math.imul(Math.round(z * 1000) | 0, 83492791)
  h = Math.imul(h ^ (h >>> 13), 0x5bd1e995)
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296
}

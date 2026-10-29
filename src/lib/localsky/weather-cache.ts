// A per-process cache also protects dynamic routes and concurrent cache misses.
// Complements the existing Next fetch cache without requiring external storage.
export function createWeatherCache<T>(maxEntries = 500) {
  const entries = new Map<string, { promise: Promise<T>; expiresAt: number }>()

  return (key: string, ttlSeconds: number, load: () => Promise<T>): Promise<T> => {
    const cached = entries.get(key)
    if (cached && cached.expiresAt > Date.now()) return cached.promise

    entries.delete(key)
    while (entries.size >= maxEntries) entries.delete(entries.keys().next().value!)

    const promise = Promise.resolve()
      .then(load)
      .then(
        (value) => {
          entry.expiresAt = Date.now() + ttlSeconds * 1000
          return value
        },
        (error: unknown) => {
          if (entries.get(key) === entry) entries.delete(key)
          throw error
        },
      )
    const entry = { promise, expiresAt: Infinity }
    entries.set(key, entry)
    return entry.promise
  }
}

/**
 * Small edge cache for third-party API data fetched at request time.
 *
 * On Cloudflare Workers this uses the Cache API (`caches.default`), which is
 * per data center and survives across isolates. Everywhere else (astro dev,
 * Node prerendering) it falls back to an in-memory map so local development
 * does not hammer the upstream APIs either.
 *
 * Values are stored as JSON, so loaders must return JSON-serialisable data.
 * Use `revive` to restore anything richer (for example Date objects).
 */

const CACHE_ORIGIN = "https://data-cache.santoshyadav.dev";

interface CacheOptions<T> {
  /** Seconds the value stays fresh. */
  ttl: number;
  /** Return false to skip caching (for example an empty result after an outage). */
  shouldCache?: (value: T) => boolean;
  /** Rebuild non-JSON values (such as Date) after reading from the cache. */
  revive?: (value: T) => T;
}

const memory = new Map<string, { expires: number; value: unknown }>();

function getEdgeCache(): Cache | undefined {
  const storage = (
    globalThis as { caches?: CacheStorage & { default?: Cache } }
  ).caches;
  return storage?.default;
}

export async function cached<T>(
  key: string,
  loader: () => Promise<T>,
  { ttl, shouldCache = () => true, revive = (value) => value }: CacheOptions<T>,
): Promise<T> {
  const edge = getEdgeCache();
  const request = new Request(`${CACHE_ORIGIN}/${encodeURIComponent(key)}`);

  try {
    if (edge) {
      const hit = await edge.match(request);
      if (hit) return revive((await hit.json()) as T);
    } else {
      const hit = memory.get(key);
      if (hit && hit.expires > Date.now()) return revive(hit.value as T);
    }
  } catch (error) {
    console.warn(`Cache read failed for ${key}:`, error);
  }

  const value = await loader();
  if (!shouldCache(value)) return value;

  try {
    if (edge) {
      await edge.put(
        request,
        new Response(JSON.stringify(value), {
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": `public, max-age=${ttl}`,
          },
        }),
      );
    } else {
      memory.set(key, { expires: Date.now() + ttl * 1000, value });
    }
  } catch (error) {
    console.warn(`Cache write failed for ${key}:`, error);
  }

  return value;
}

export const nonEmpty = <T>(value: T[]) => value.length > 0;

/** Cache-Control for server island responses: short browser cache, serve stale while refreshing. */
export const ISLAND_CACHE_CONTROL =
  "public, max-age=300, stale-while-revalidate=3600";

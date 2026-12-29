# Media API

The primary library gateway is `https://galaxa-ai-backend.vercel.app`.
Responses use JSON. The Worker retains the existing media routes during migration.

| Method | Path | Parameters |
| --- | --- | --- |
| GET | `/api/health` | None |
| GET | `/api/media/providers` | None |
| GET | `/api/media/search` | `q`, `type`, `page`, `limit`, `kind`, `license` |
| GET | `/api/media/providers/:provider` | Same search parameters |
| GET | `/api/media/audio` | `q`, optional `type=sfx`, page and limit |
| GET | `/api/media/3d` | `q`, optional kind, page and limit |
| GET | `/api/media/asset` | `provider` and `id` from a result |

Types are `all`, `image`, `video`, `audio`, `sfx`, and `3d`. Kinds are
`hdri`, `texture`, `material`, `model`, and `scene`. License filters are
`cc0`, `by`, and `other`. Other includes licenses requiring review.
Pages start at zero and limits range from 1 to 40. Filtering can reduce result
counts. Search returns query translation status, items, provider status and
pagination. Individual unavailable providers return 503 and upstream failures
return 502. Unified search isolates provider failures.

~~~text
GET /api/media/search?q=forest&type=image&page=0&limit=20
GET /api/media/3d?q=wood&kind=texture
GET /api/media/providers/openverse?q=rain&type=audio&license=by
GET /api/media/asset?provider=nasa&id=nasa%3Aas11-40-5874
~~~

Items include ID, provider, title, description, type, asset family and kind,
source URL, creator, license and license URL, attribution, preview and download
URLs, dimensions, duration, format, commercial-use status, review status and
authentication requirement. Unknown values remain empty or null. Source rights
must be checked before use. Sketchfab previews link to the source and downloads
remain disabled until an authenticated download flow is implemented.

The existing shared Redis cache coalesces requests across instances. Keys include
provider, normalized query, type, page, limit, kind and license. Pixabay caches
upstream search responses for 24 hours and uses only the base application key.
Freesound also uses only the base key and requires commercial approval and shared
Redis in production. Both fail closed without shared Redis in production.
Other providers use bounded local caching in development and may bypass Redis
on failure in production. Signed URLs and partial results are not stored.
Searches are limited to four concurrent providers, with a configurable deadline
of 12 seconds by default. A positive `MEDIA_CACHE_TTL_SECONDS` caps non-Pixabay
TTLs. The default for new providers is 600 seconds.

Arabic queries retain the original text and use the existing local phrase mapper.
The legacy `/api/poly-haven` endpoint remains available.

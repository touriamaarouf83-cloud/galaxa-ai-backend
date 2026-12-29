# Media API

The production library base URL is `https://galaxa-ai-backend.vercel.app`.
Responses use JSON.

## Endpoints

| Method | Path | Parameters |
| --- | --- | --- |
| GET | `/api/health` | None |
| GET | `/api/media/search` | `q` required, `type`, `page`, `limit`, `kind` optional |
| GET | `/api/media/providers/:provider` | Same search parameters |
| GET | `/api/media/audio` | `q`, optional `type=sfx`, `page`, `limit` |
| GET | `/api/media/3d` | `q`, optional `kind`, `page`, `limit` |
| GET | `/api/media/asset` | `provider` and `id` from a search result |

`type` accepts `all`, `image`, `video`, `audio`, `sfx`, or `3d`. `kind` accepts
`hdri`, `texture`, or `model` for 3D. Providers are `wikimedia`, `nasa`,
`archive`, `polyhaven`, `pixabay`, and `freesound`. Page numbers start at zero.
Limits range from 1 to 40. Archive returns at most 12 search documents per
page. Filtering and unavailable metadata may reduce the result count.

## Examples

~~~text
GET /api/health
GET /api/media/search?q=forest&type=image&page=0&limit=20
GET /api/media/audio?q=rain&type=sfx
GET /api/media/3d?q=wood&kind=texture
GET /api/media/providers/nasa?q=moon
GET /api/media/asset?provider=nasa&id=nasa%3Aas11-40-5874
~~~

Health response

~~~json
{ "data": { "status": "ok", "service": "galaxa-media" } }
~~~

Search returns `data.query` with `original`, `translated`, and `status`; `data.items` with normalized media; `data.providers` with per-provider status and count; and `data.pagination` with page and limit. A valid empty search can return an empty `items` array. Provider status is `ok`, `partial`, `skipped`, or `error`. An individual provider failure returns 502. A unified search can return 200 with provider errors recorded in `providers`.

Each item includes `id`, `provider`, `title`, `type`, `assetFamily`, `assetKind`, `source`, `sourceUrl`, `creator`, `license`, `licenseUrl`, `attributionText`, `thumbnailUrl`, `previewUrl`, `downloadUrl`, dimensions, duration, format, `commercialUse`, and `needsReview`. Unknown values can be null or empty strings. A preview does not grant download or commercial rights.

Asset lookup returns `{ "data": <item> }`. Errors use `{ "error": { "code": "invalid_request", "message": "..." } }`. Invalid requests return 400, unknown paths or assets 404, unsupported methods 405, and upstream failures 502.

Arabic queries retain the original text. The default translator maps a limited local phrase dictionary. Status is `not-needed`, `mapped`, `untranslated`, or `failed`. A custom translator can be supplied to `createMediaEngine({ translate })`; it receives the original string and an options object containing a cancellation signal.

Provider searches use a shared Upstash Redis cache in production. Keys hash
the version, provider, normalized effective query, type, page, limit and kind.
Pixabay caches individual upstream requests for 24 hours. Production Pixabay
requests fail closed when shared Redis is unavailable. Pixabay previews are not permanently stored,
and its `downloadUrl` is intentionally empty. This API does not implement a
permanent Pixabay asset-import flow. The legacy `/api/poly-haven` endpoint
remains available.

Freesound uses only `FREESOUND_API_KEY`; suffixed keys are deliberately ignored.
Production Freesound access requires `FREESOUND_COMMERCIAL_USE_APPROVED=true`
and shared Redis request accounting. The default is false. Preserve creator
attribution and each sound's actual license.

Default search TTLs in seconds are Pixabay 86400, Freesound 600, Wikimedia and
NASA 1800, Archive 900, and Poly Haven 3600. A positive
`MEDIA_CACHE_TTL_SECONDS` caps the non-Pixabay defaults. Signed URLs are not
cached. Asset lookups are live except for Pixabay, which uses its mandatory
upstream cache. Change the cache version in `server/mediaCache.js` to invalidate
entries without deleting unrelated Redis data. Generic providers bypass Redis
on failure. Freesound and Pixabay require Redis in production. Cache events
are logged without keys, queries or URLs. The development cache is bounded
and local to the process.

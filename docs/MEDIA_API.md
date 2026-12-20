# Media API

Base URL is the deployed origin, for example `https://<project>.vercel.app`. No deployment URL is configured. Responses use JSON.

## Endpoints

| Method | Path | Parameters |
| --- | --- | --- |
| GET | `/api/health` | None |
| GET | `/api/media/search` | `q` required, `type`, `page`, `limit`, `kind` optional |
| GET | `/api/media/images` | `q`, `page`, `limit` |
| GET | `/api/media/videos` | `q`, `page`, `limit` |
| GET | `/api/media/providers` | None, returns configuration status and supported types |
| GET | `/api/media/providers/:provider` | Same search parameters |
| GET | `/api/media/audio` | `q`, optional `type=sfx`, `page`, `limit` |
| GET | `/api/media/3d` | `q`, optional `kind`, `page`, `limit` |
| GET | `/api/media/asset` | `provider` and `id` from a search result |

`type` accepts `all`, `image`, `video`, `audio`, `sfx`, or `3d`. `kind` accepts `hdri`, `texture`, or `model` for 3D. Providers are `wikimedia`, `nasa`, `archive`, `polyhaven`, `pixabay`, and `freesound`. Page numbers start at zero. Limits range from 1 to 40. Archive returns at most 12 search documents per page. Filtering and unavailable metadata may reduce the result count.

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

Search caches are bounded and local to each running instance. They are not shared across Vercel instances. The legacy `/api/poly-haven` endpoint remains available.

Provider status can also be `unavailable` when optional configuration is absent.
The provider configuration endpoint reports `configured` or `unavailable`.
It does not verify upstream connectivity. Pixabay images and Freesound sounds
may have previews without an original download URL. Open the source page to
obtain the original under the applicable terms.

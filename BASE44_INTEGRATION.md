# Base44 integration

Base44 owns user authentication, teams, plans, and Galaxa credits. Configure
two independent server-side base URLs:

| Service | Base URL | Owner |
| --- | --- | --- |
| Media library | `https://galaxa-ai-backend.vercel.app` | Vercel |
| AI generation | `https://galaxa-ai-backend.touria-maarouf83.workers.dev` | Cloudflare Worker |

The Vite editor reads public `VITE_MEDIA_API_BASE_URL`; it does not call AI
endpoints. For an external Base44-hosted UI, configure equivalent URLs in
Base44 rather than assuming Vite build variables affect that application.

## Authentication and credits

Use a Base44 backend function as the relay for AI calls. Store
`GALAXA_API_SECRET` only as a Cloudflare Worker secret and in the trusted
Base44 server environment; send `Authorization: Bearer <secret>` from that
function. Never expose it to browser JavaScript or `VITE_` variables. CORS
allowlisting is not authentication. The Worker accepts service-to-service
authentication, not a Base44 user identity; the relay must authenticate the
user and apply plan/credit checks itself.

Deduct Galaxa credits only after successful generation. This backend does not
implement user billing or credit accounting. Media search and browsing do not
consume AI-generation credits.

## Media calls

Call the Vercel API with
`GET /api/media/search?q=forest&type=image&page=0&limit=20`,
`GET /api/media/providers`, or
`GET /api/media/asset?provider=...&id=...`. Preserve `data.items` attribution,
license, and review fields. Use `previewUrl` for previews. Pixabay result URLs
are temporary previews; this API does not implement permanent asset import.

## AI calls

From the Base44 server function, call `POST /api/ai/generate` or
`POST /api/ai/chat` with a body such as:

~~~json
{ "provider": "gemini", "prompt": "Summarize this scene", "max_tokens": 512 }
~~~

The normalized success body contains `text`, `provider`, `model`, and `usage`.
Streaming uses `POST /api/ai/stream` and returns server-sent events. Forward a
validated `x-request-id` for tracing, apply an upstream timeout, and return
sanitized `{ "error": { "code": "..." } }` failures. Do not forward provider
secrets or raw upstream error bodies.

See [AI API](docs/AI_API.md), [Media API](docs/MEDIA_API.md), and the
[deployment guide](docs/DEPLOYMENT.md) for environment and binding setup.

For copy-ready server relay code and the complete feature endpoint matrix,
see [Galaxa feature handoff](docs/GALAXA_FEATURE_HANDOFF.md).

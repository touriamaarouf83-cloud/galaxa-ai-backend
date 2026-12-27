# Dual gateway topology

## Production ownership

| Gateway | Base URL | Owned routes |
| --- | --- | --- |
| Vercel library backend | `https://galaxa-ai-backend.vercel.app` | `/api/health`, `/api/media/*`, and legacy `/api/poly-haven` |
| Cloudflare AI Worker | `https://galaxa-ai-backend.touria-maarouf83.workers.dev` | `/api/ai/*` |

The Vite editor's optional `VITE_MEDIA_API_BASE_URL` is a public URL only and
defaults to the production Vercel media API in production builds. Use a
separate `VITE_AI_API_BASE_URL` only if a Vite client is later implemented; this
repository has no browser AI client. Base44 is hosted separately and must be
configured with these two URLs in its own application settings.

## Staged media migration

Vercel media routes exist and have local HTTP route coverage. The deployed
Vercel hostname could not be resolved from the development environment, so
the production health/provider/search checks were not verified. The Cloudflare
Worker therefore retains its pre-existing media routes temporarily to avoid
breaking clients still pointed there. This is a migration bridge, not the
target topology.

Before removing those routes:

1. Deploy this branch's Vercel preview and confirm `/api/health`,
   `/api/media/providers`, and `/api/media/search?q=forest`.
2. Move the Vite media base URL and Base44 library setting to the Vercel URL.
3. Confirm deployed clients are using Vercel and repeat production media checks.
4. Remove the media imports/routes from `server/worker.js` in a follow-up
   change only after traffic migration has been confirmed.

The Worker serves AI only after this verification gate is satisfied. No live
deployment success is claimed here.

## Request and auth hand-off

Media requests are GET JSON requests to Vercel and do not spend AI credits.
AI requests should go from browser to a Base44 server-side relay, then to the
Worker with `Authorization: Bearer <GALAXA_API_SECRET>`. The relay verifies
the Base44 session/user, plan and available credits; it must not trust an
identity field supplied only in the request body. Deduct credits only after a
successful generation. Pass a validated correlation ID through `x-request-id`,
apply a bounded timeout, and map backend failures to sanitized errors.

See [Base44 integration](../BASE44_INTEGRATION.md),
[Media API](MEDIA_API.md), and [AI API](AI_API.md).

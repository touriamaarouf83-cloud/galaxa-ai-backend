# Dual gateway topology

| Gateway | Base URL | Routes |
| --- | --- | --- |
| Vercel library | `https://galaxa-ai-backend.vercel.app` | `/api/health`, `/api/media/*`, legacy `/api/poly-haven` |
| Cloudflare AI Worker | `https://galaxa-ai-backend.touria-maarouf83.workers.dev` | `/api/ai/*` and temporary media compatibility routes |

The Vite stock client appends `/providers/:provider` to
`VITE_MEDIA_API_BASE_URL`. Set the public value to
`https://galaxa-ai-backend.vercel.app/api/media` for the primary library.
The supplied `https://workers.dev` is incomplete and points to neither project.
Rebuild the frontend after changing the Vercel variable. Base44 has separate
application settings and must use the appropriate gateway URLs. Keep
`GALAXA_API_SECRET` server-side. No `VITE_` variable may contain credentials.

Public smoke checks on 2026-12-29 returned 200 for the Vercel health and provider
routes, a one-result NASA search, and Worker AI health and provider status. The
deployed provider lists reflected the previous code. These checks do not verify
this branch or authenticated generation. The deployed media status showed
Pixabay and Freesound unavailable. Worker status listed Gemini, Groq and Kilo
with 5, 5 and 6 keys respectively, and did not list Z.AI.

Media routes remain on the Worker for compatibility. Confirm clients have moved
to Vercel before removing them in a separate migration.

## Identity and credits

The Base44 server relay authenticates the user, checks entitlement and available
credits, and calls the Worker with the service secret. The repository does not
contain the Base44 credit ledger. The relay must atomically record a successful
generation and debit at most once using the same stable, globally unique
request ID. Do not debit on errors, cancellations, incomplete SSE streams, or
duplicate responses. For streaming, wait for a clean completed stream. A
completed request with a lost response needs ledger reconciliation. See
[AI API](AI_API.md) for the Worker request lease and its limits.

See [Base44 integration](../BASE44_INTEGRATION.md) and [Media API](MEDIA_API.md).

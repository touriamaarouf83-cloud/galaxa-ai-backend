# Deployment and environment setup

Use Node.js 22 for Vercel and install with `npm ci`.

## Vercel media backend

Set server-only environment variables:

- `PIXABAY_API_KEY` and optional `PIXABAY_API_KEY1` through `PIXABAY_API_KEY20`.
- `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` for shared Pixabay
  24-hour caching and shared provider quota state.
- `FREESOUND_API_KEY` for one authorized application credential only.
- `FREESOUND_COMMERCIAL_USE_APPROVED=false` by default. Change it to `true`
  only after obtaining the applicable written commercial permission/license.
- `MEDIA_CACHE_TTL_SECONDS` and `MEDIA_SEARCH_TIMEOUT_MS` remain optional.

Do not set or use suffixed Freesound credentials as a quota pool. In production
Freesound is unavailable unless commercial approval and Redis are both present.
Pixabay also fails closed in production when shared Redis is missing or down.
Provider errors and 429 responses are surfaced as sanitized provider failures.

Vercel deployment checks:

~~~sh
curl -i https://galaxa-ai-backend.vercel.app/api/health
curl -i https://galaxa-ai-backend.vercel.app/api/media/providers
curl -i 'https://galaxa-ai-backend.vercel.app/api/media/search?q=forest'
~~~

## Cloudflare Worker AI

Configure Worker secrets with the dashboard or Wrangler:

~~~sh
npx wrangler secret put GALAXA_API_SECRET
npx wrangler secret put GEMINI_API_KEY
npx wrangler secret put GROQ_API_KEY
npx wrangler secret put KILO_API_KEY
~~~

Add suffixed provider API key secrets only for credentials actually issued by
their providers: Gemini `_KEY1`–`_KEY4`, Groq `_KEY1`–`_KEY4`, and Kilo
`_KEY1`–`_KEY5`. Configure non-secret vars `GEMINI_MODEL`, `GROQ_MODEL`,
`KILO_MODEL`, and the exact `ALLOWED_ORIGINS` list. Set
`GEMINI_PROJECT_ID` through `_PROJECT_ID4` to their actual project IDs; missing
mapping keeps keys in the shared unmapped Gemini quota group. Optional safety
limits are `*_DAILY_REQUEST_LIMIT` and `*_DAILY_TOKEN_LIMIT`; zero/unset means
no local daily ceiling. Optional `GROQ_QUOTA_GROUP` and `KILO_QUOTA_GROUP`
should identify actual shared account/organization quota scopes, not individual
keys.

`wrangler.jsonc` declares the `AI_QUOTA` Durable Object binding and SQLite
migration (`v1-ai-quota`). Apply that migration during the first deployment.
The Worker stores variable names, indices, and quota state only—never raw API
keys. Optional cache binding `AI_CACHE` is not configured in this repository;
AI caching safely stays disabled without it. If needed, create a real namespace
and add its actual ID before enabling it; do not use a placeholder namespace
ID.

In the Cloudflare dashboard:

1. Open Workers & Pages → `galaxa-ai-backend` → Settings → Bindings.
2. Add a Durable Object namespace binding named `AI_QUOTA` pointing to class
   `AIQuota`, deployed from this Wrangler migration.
3. Add the secrets and non-secret vars listed above. Set `ALLOWED_ORIGINS` to
   the exact Base44 origin(s), not the example placeholder.
4. Deploy the branch and confirm the SQLite Durable Object migration is applied.
5. Test health/provider endpoints, then authenticate generation through the
   trusted Base44 server relay.

Alternatively, deploy using `npm run worker:deploy`; validate configuration
first with `npm run worker:check`. Use the separate branch/deployment process
for production promotion. This task did not deploy or alter production.

Worker checks:

~~~sh
curl -i https://galaxa-ai-backend.touria-maarouf83.workers.dev/api/ai/health
curl -i https://galaxa-ai-backend.touria-maarouf83.workers.dev/api/ai/providers
~~~

The legacy Worker media route is retained until Vercel production routes and
client migration are verified; see [dual gateway migration](DUAL_GATEWAY.md).

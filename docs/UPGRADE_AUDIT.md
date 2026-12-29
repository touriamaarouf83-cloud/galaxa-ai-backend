# Backend upgrade audit

## Existing architecture

The reviewed default branch was `main` at `ae138df`. It already contained
Gemini, Groq and Kilo adapters, a Cloudflare Durable Object for quota tracking,
six media providers, a normalized media engine, Redis caching, a Vite editor,
and Vercel API routes. Base44 owns user identity and credits outside this repo.

## Added

The Worker now supports Z.AI and task-based, server-controlled model profiles.
The existing quota binding handles shared groups, round-robin selection,
quarantine, cooldowns and optional request leases. The media engine now includes
Pexels, Openverse, ambientCG, Sketchfab, Smithsonian and NASA 3D. The editor
exposes these providers and preserves rights metadata.

## Modified

Existing provider adapters, routing, response normalization, cache keys,
quota handling, media registration, search validation, UI and documentation
were updated in place. Pixabay uses one application key and its 24-hour cache.
Freesound remains gated by commercial approval and shared Redis in production.
The Worker retains its media compatibility routes.

## Verification

`npm test` passed 65 tests, including mocked routing, quota, stream, media,
license, caching and failure cases. `npm run build` passed. `npm run worker:check`
passed as a Wrangler dry run. `git diff --check` passed. Tests use mocked
provider responses and do not consume AI generation quota.

Public checks on 2026-12-29 returned 200 for the existing Worker AI health and
provider status, Vercel health and provider status, and a single-result NASA
search. One-result local adapter searches succeeded for ambientCG, Openverse, Sketchfab,
Smithsonian and the NASA repository. A Pexels request without a key returned
401. These checks do not validate the new branch in production. Authenticated
AI generation, Pexels, production Redis and the Base44 credit ledger were not
live-tested.

## Configuration and remaining gates

* Cloudflare needs `GALAXA_API_SECRET`, the existing provider keys and
  `AI_QUOTA`. Configure `ZAI_API_KEY` and optional numbered keys for Z.AI.
  Optional model overrides and quota limits are described in [AI API](AI_API.md).
* Set Vercel `VITE_MEDIA_API_BASE_URL` to
  `https://galaxa-ai-backend.vercel.app/api/media` and rebuild. The supplied
  `https://workers.dev` value is incomplete. The actual Worker URL is
  `https://galaxa-ai-backend.touria-maarouf83.workers.dev`.
* Set `PEXELS_API_KEY` on the media server to enable Pexels. Keep
  `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` configured for shared
  production caching. Pixabay requires its base application key. Freesound
  requires its base key and explicit commercial approval via
  `FREESOUND_COMMERCIAL_USE_APPROVED=true` after obtaining authorization.
* Sketchfab downloads remain disabled. A user OAuth download flow is not
  implemented. Smithsonian uses the documented Open Access file-search API and
  needs no additional key.
* The existing public provider status showed no Z.AI entry and unavailable
  Pixabay and Freesound. Verify environment settings in the actual deployment.
  The supplied Vercel environment value was not independently read from its
  dashboard.
* Base44 must authenticate users, check entitlements and atomically debit once
  after successful generation or complete streaming. The ledger is outside this
  repository and still needs integration verification. Request leases protect
  the Worker from duplicate IDs for 24 hours after success.

## Operational decisions

Quota counters now use provider and quota group rather than model. The new
`ai-quota-v2` namespace starts fresh counters at rollout. Configure daily limits
conservatively during the transition. Gemini projects are independent only when
all configured keys have explicit project mappings. Other providers share one
account group per provider. Never use additional keys to circumvent limits.

Unknown custom models receive only common generation settings. Configure a
catalog entry with verified capabilities before relying on JSON or reasoning
settings for a custom model. Sketchfab search can display previews and source
links without granting downloads. NASA 3D items require individual credit review.

## Changed files

- `.env.example`
- `docs/AI_API.md`
- `docs/DUAL_GATEWAY.md`
- `docs/MEDIA_API.md`
- `docs/PROVIDERS.md`
- `docs/UPGRADE_AUDIT.md`
- `server/ai/aiCache.js`
- `server/ai/aiHandler.js`
- `server/ai/keyRegistry.js`
- `server/ai/modelCatalog.js`
- `server/ai/normalizeResponse.js`
- `server/ai/providerRouter.js`
- `server/ai/providers/gemini.js`
- `server/ai/providers/groq.js`
- `server/ai/providers/kilo.js`
- `server/ai/providers/shared.js`
- `server/ai/providers/zai.js`
- `server/ai/quotaDurableObject.js`
- `server/ai/quotaManager.js`
- `server/ai/requestIdempotency.js`
- `server/extendedMedia.js`
- `server/mediaCache.js`
- `server/mediaEngine.js`
- `server/mediaHandler.js`
- `server/pixabay.js`
- `src/services/components/stock/StockMediaBrowser.jsx`
- `src/services/components/stock/StockMediaCard.jsx`
- `src/services/stock/index.js`
- `src/services/stock/messages.js`
- `src/services/stock/normalizeMedia.js`
- `test/ai-upgrade.test.js`
- `test/extended-media.test.js`
- `test/media-cache.test.js`
- `wrangler.jsonc`

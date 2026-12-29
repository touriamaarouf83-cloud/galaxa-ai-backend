# AI API

The Cloudflare Worker owns `/api/ai/*` at
`https://galaxa-ai-backend.touria-maarouf83.workers.dev`.
Generation requires the `AI_QUOTA` Durable Object binding and the server-side
`GALAXA_API_SECRET`. Base44 authenticates users and owns credits. Never expose
the service secret or provider keys to browsers.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/ai/health` | Worker health |
| GET | `/api/ai/providers` | Key counts and quota-scope labels |
| POST | `/api/ai/generate` or `/api/ai/chat` | Prompt or messages |
| POST | `/api/ai/stream` | Server-sent events |

Send `Authorization: Bearer <server-side-secret>` from the trusted relay.
Example body

~~~json
{"task":"youtube_script","modelTier":"quality","prompt":"Outline a short video","options":{"temperature":0.75,"maxOutputTokens":6000,"thinkingLevel":"medium","responseFormat":"text","stream":true}}
~~~

Tasks are `youtube_titles`, `youtube_hooks`, `youtube_script`, `storytelling`,
`research`, `seo`, `analytics`, `json_extraction`, `nova`, and `deep_analysis`.
Tiers are `fast`, `balanced`, and `reasoning`; `quality` aliases balanced.
Options also accept `topP` and `topK` where supported. Unsupported model
parameters are omitted. JSON mode validates the completed response. The legacy
`temperature`, `max_tokens`, `provider`, `model`, and `stream` fields remain
available. Explicit model IDs require a provider and must be in the server catalog
or configured by an administrator.

Each provider has optional `<PROVIDER>_MODEL_FAST`, `<PROVIDER>_MODEL_QUALITY`,
and legacy `<PROVIDER>_MODEL` settings. The provider prefixes are GEMINI, GROQ,
KILO and ZAI. The quality setting covers balanced and reasoning when set. An optional
`<PROVIDER>_MODEL_<TASK>` overrides the model for a task when no explicit tier
is requested, such as `GROQ_MODEL_YOUTUBE_SCRIPT`.
Optional `AI_TASK_PROFILES` is a JSON object keyed by task with validated
`tier`, `temperature`, `maxOutputTokens`, `topP`, `topK`, `thinkingLevel`
and `responseFormat` overrides. Unknown configured models receive only common
output and streaming settings. The catalog contains provider-specific
capabilities. Z.AI defaults to the standard endpoint. Set `ZAI_BASE_URL` to
`https://api.z.ai/api/coding/paas/v4` only with the appropriate plan.

Numbered keys are discovered automatically. Gemini keys share a project quota
unless all project IDs are mapped using `GEMINI_PROJECT_ID` and matching numeric
suffixes. Other providers use one account group per provider, optionally named
with `GROQ_QUOTA_GROUP`, `KILO_QUOTA_GROUP`, or `ZAI_QUOTA_GROUP`. Set daily
request and token limits with `<PROVIDER>_DAILY_REQUEST_LIMIT` and
`<PROVIDER>_DAILY_TOKEN_LIMIT` where appropriate. Key rotation does not create
additional quota. A 429 cools down the shared group. Authentication failures
quarantine the key. Transient errors have bounded retries and may fall back to
another configured provider. An explicitly pinned model cannot move providers.

Non-stream responses contain `text`, `provider`, `model`, and `usage`.
Errors contain a sanitized `error.code`. Streaming forwards provider SSE and
requires a completion marker and nonempty text. A truncated or cancelled stream
does not report successful usage. Optional `AI_CACHE` requires explicit public
scope, cache opt-in and explicit zero temperature. Avoid caching private prompts.

The trusted relay should send a stable, globally unique `x-request-id` for each
logical generation. The Worker leases the ID during processing, rejects
duplicates with 409, and retains successful IDs for 24 hours. Failed and
cancelled requests release the lease. The relay must still use an atomic,
idempotent credit ledger and charge only after a successful non-stream response
or fully completed stream. The Worker has no access to the Base44 ledger.
A relay disconnect after generation can leave a completed ID without a delivered
response. Reconcile using the relay ledger rather than automatically charging
again. IDs are scoped to this Worker deployment.

Official references
[Gemini models](https://ai.google.dev/gemini-api/docs/models),
[Groq models](https://console.groq.com/docs/models),
[Kilo gateway](https://kilo.ai/docs/gateway/api-reference),
[Z.AI GLM 5.4](https://docs.z.ai/guides/llm/glm-5.4),
[Z.AI chat](https://docs.z.ai/api-reference/llm/chat-completion).

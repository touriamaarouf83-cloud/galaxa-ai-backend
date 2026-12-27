# AI API

The Cloudflare Worker AI base URL is
`https://galaxa-ai-backend.touria-maarouf83.workers.dev`. It requires the
`AI_QUOTA` Durable Object binding and the `GALAXA_API_SECRET` Worker secret
for generation requests. Do not send that secret from browser JavaScript.
Base44 must authenticate users and relay AI calls from a trusted backend.

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/ai/health` | Worker health |
| GET | `/api/ai/providers` | Configured provider key counts and quota-scope labels |
| POST | `/api/ai/generate` | One prompt or message list |
| POST | `/api/ai/chat` | Chat message list or prompt |
| POST | `/api/ai/stream` | SSE stream |

Generation accepts `provider` (`gemini`, `groq`, `kilo`), `model`, `prompt`,
`messages`, `temperature`, `max_tokens`, and optional explicit cache settings
`cache: true, cacheScope: "public"`. The default does not cache. Cache hits are
available only with `AI_CACHE` bound, public scope, and deterministic
temperature zero. Streaming, failures, and private requests are not cached.

~~~http
POST /api/ai/chat
Authorization: Bearer <server-side-secret>
Content-Type: application/json
x-request-id: <optional-correlation-id>

{"provider":"groq","messages":[{"role":"user","content":"Hello"}],"max_tokens":256}
~~~

Non-stream success:

~~~json
{"text":"Hello.","provider":"groq","model":"provider-model","usage":{"prompt_tokens":4}}
~~~

Errors use `{ "error": { "code": "..." } }` and never include upstream
credential material or raw provider error messages. Important codes include
`unauthorized`, `origin_not_allowed`, `quota_storage_unavailable`,
`provider_rate_limited`, `provider_quota_exhausted`, and `no_provider_available`.
`x-request-id` is returned for correlation. Client disconnects cancel upstream
work. The configured provider timeout is 45 seconds.

`POST /api/ai/stream` responds with `text/event-stream` and forwards the
upstream provider's SSE events without JSON buffering. For Gemini it uses
`streamGenerateContent?alt=sse`; Groq and Kilo use OpenAI-compatible streaming.
The response body is cancelled when the downstream client cancels.

Provider accounts may share project, account, or organization quotas even
when multiple API keys are configured. Gemini keys are grouped by project ID;
missing project mappings deliberately collapse to one shared group. Groq and
Kilo keys share their configured quota group (default `shared`). A provider
429 establishes a cooldown and is not retried with another key in the same
quota group or through a different provider. Explicitly mapped Gemini projects
are separate quota groups; an independent group may still be tried.
Authentication failures quarantine only the failing credential.

Base44 owns identity, billing, and application credits. Deduct credits only
after a successful generation. The Worker service secret is not end-user
authentication and must remain server-side.

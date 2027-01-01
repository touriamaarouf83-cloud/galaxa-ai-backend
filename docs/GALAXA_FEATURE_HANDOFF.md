# Galaxa feature integration handoff

## Public browser configuration

Set only public URLs in the external host:

~~~env
VITE_MEDIA_API_BASE_URL=https://galaxa-ai-backend.vercel.app/api/media
VITE_GALAXA_AI_BASE_URL=https://galaxa-ai-backend.touria-maarouf83.workers.dev
~~~

Never put `GALAXA_API_SECRET`, provider keys, Kaggle credentials or Civitai keys
in a `VITE_` variable.

## Base44 server relay

For each paid operation, the Base44 backend must:

1. Authenticate the Base44 user and verify project/feature entitlements.
2. Create a unique request ID and reservation ID.
3. Reserve the approved credit amount atomically.
4. Call the Worker with `Authorization: Bearer <GALAXA_API_SECRET>`.
5. Forward the request ID and a bounded upstream timeout.
6. Confirm the reservation exactly once after verified success.
7. Release the reservation on failure or cancellation.

Example Base44 function:

~~~js
export async function galaxaGenerate({ prompt, provider, requestId, userId }) {
  const reservation = await base44.credits.reserve({ userId, feature: "ai_text", amount: 1 });
  try {
    const response = await fetch(
      "https://galaxa-ai-backend.touria-maarouf83.workers.dev/api/ai/generate",
      {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${GALAXA_API_SECRET}`,
          "Content-Type": "application/json",
          "X-Request-ID": requestId
        },
        body: JSON.stringify({ prompt, provider, max_tokens: 1000 })
      }
    );
    const body = await response.json();
    if (!response.ok) throw new Error(body.error?.code || "provider_error");
    await base44.credits.confirm(reservation.id, requestId);
    return body;
  } catch (error) {
    await base44.credits.release(reservation.id, requestId);
    throw error;
  }
}
~~~

## Endpoint matrix

| Operation | Endpoint | Credit owner |
| --- | --- | --- |
| Text | `POST /api/ai/generate` | Base44 |
| Chat | `POST /api/ai/chat` | Base44 |
| Stream | `POST /api/ai/stream` | Base44 |
| Vision | `POST /api/vision/analyze` | Base44 after successful JSON |
| TTS voices | `GET /api/tts/voices` | No charge |
| TTS synthesis | `POST /api/tts/synthesize` | Base44 after non-empty MP3 |
| Groq STT fallback | `POST /api/stt/transcribe` | Base44 per approved policy |
| Kaggle jobs | `POST/GET/DELETE /api/video/jobs[/id]` | Base44 after verified output |

The browser may call Pollinations Classic directly. It is not a Galaxa credit
operation and must never be proxied by the Worker or Vercel.

## Feature status

- Civitai is a video archive provider. Public browsing is restricted to
  `browsingLevel=1`; no download is enabled.
- TTS is present as a validated voice/status contract. It returns
  `tts_not_implemented` until an officially suitable runtime is verified.
- STT uses Transformers.js v3 in a dedicated worker. Groq is not used on the
  successful local path and remains a server fallback only.
- Kaggle jobs are stored in a Worker Durable Object. Production execution
  remains unavailable until `KAGGLE_USERNAME` and `KAGGLE_KEY` are configured
  and the authenticated Notebook API flow is implemented.
- Vision requires server-side inline image data and a Gemini vision-capable
  model. Remote URLs are intentionally not fetched.

## Remaining trust limits

A signed Base44 operation token proves authorization and single use, not that
client-side Whisper actually ran. The browser therefore cannot be treated as
tamper-proof for paid local transcription. Keep local STT free or require an
approved server-side anti-abuse option for paid use.

# Base44 integration

The Base44 application is outside this repository. Its integration has not been changed. The API base URL is the origin of a deployed Vercel project, such as `https://<project>.vercel.app`. No actual project URL is known yet.

1. After an approved deployment, open `/api/health` at that origin and confirm the JSON status is `ok`.
2. In the Base44 application, choose the media library view and connect its search action to the deployed `/api/media/search` endpoint. Supply `q`, `type`, `page`, and `limit` as described in [Media API](docs/MEDIA_API.md).
3. Use a Base44 backend function as the application-side relay if the browser cannot call the API directly. Return the JSON `data` object to the view. Base44 documents backend functions in its [backend features guide](https://docs.base44.com/developers/backend/overview/features).
4. Render `data.items`, preserve the original query, and display provider errors or partial results from `data.providers`. Use `previewUrl` for previews and retain attribution and review fields.
5. For item details call `/api/media/asset` with the returned `provider` and `id`. Use `/api/media/audio` or `/api/media/3d` for those library views.

The current API does not implement cross-origin response configuration or application authentication. Direct browser access from the Base44 origin is not configured. Authentication integration and production traffic controls require separate work before exposing a production service. No Base44 credentials were supplied or created.

Optional server settings are `MEDIA_CACHE_TTL_SECONDS` and `MEDIA_SEARCH_TIMEOUT_MS`. Defaults are 600 seconds and 12000 milliseconds. Public providers require no keys.

Optional provider configuration uses `PIXABAY_API_KEY` and `FREESOUND_API_KEY`.
`GET /api/media/providers` reports configuration status. The image and video
views can use `/api/media/images` and `/api/media/videos` with the same search
parameters. `server/novaService.js` is available for host integration but has
no public NOVA endpoint. Its optional settings use `GROQ_API_KEY` and
`GOOGLE_AI_API_KEY`. The Base44 application remains outside this repository.

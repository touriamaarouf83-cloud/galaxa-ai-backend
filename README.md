# Galaxa Studio

## Media backend

The Node handlers in `api/` expose health, unified search, provider search,
audio, 3D, and asset metadata. Shared adapters live in `src/services/stock/`
and `server/`. See [Media API](docs/MEDIA_API.md), [Providers](docs/PROVIDERS.md),
and [Base44 integration](BASE44_INTEGRATION.md).

The public providers need no environment variables. Optional server settings
are listed in `.env.example`. The in-memory cache is local to each instance.
The API does not yet include application authentication, cross-origin response
configuration, or shared traffic controls. Production readiness remains incomplete.
See [Architecture](docs/ARCHITECTURE.md) for the application boundaries.

### Vercel deployment after approval

1. In Vercel, select the GitHub repository and the
   `codex/galaxa-backend-production` branch for a preview deployment.
2. Select Vite, use `npm ci` for installation and `npm run build` for the build,
   with `dist` as the output directory. The package declares Node.js 22.
3. After the approved preview is ready, check `/api/health` and
   `/api/media/search?q=forest` on its actual URL. Check each provider status.
4. Review the outstanding production requirements before any production release.

No Vercel deployment was performed as part of this work.

`vercel.json` records the Vite preset, install and build commands, and `dist`
output directory. No SPA catch-all rewrite is configured. API entry points
live under `api/` and are intended to run as Node functions. The local route
tests invoke these entry points over HTTP using Node; they do not verify
Vercel's deployed routing or a live deployment. Verify those on a preview
before release. See [Vite on Vercel](https://vercel.com/docs/frameworks/frontend/vite)
and [Vercel Functions](https://vercel.com/docs/functions/quickstart).

Galaxa Studio is a React and Vite editing workspace. The local entry point now opens the Studio editor with the existing stock browser available from the media library button.

## Run locally

Use Node.js 22.

~~~sh
npm ci
npm run dev
npm test
npm run build
~~~

## Application structure

- `src/main.jsx` mounts `src/studio/StudioApp.jsx`.
- `src/studio/model.js` owns the project model, track constraints, clip operations, and undo/redo history.
- `src/studio/Preview.jsx` synchronizes visual and audio clips with the playhead. `Timeline.jsx` renders tracks and handles clip moves and stock drops.
- `src/studio/ClipInspector.jsx` edits clip timing and text. Local file import stores media in IndexedDB.
- `src/studio/NovaPanel.jsx` and `tools.js` connect NOVA to explicit timeline actions. The local command interpreter supports split, remove, aspect ratio, and text. Proposed actions require a user click to apply.
- `src/studio/services.js` provides local persistence and a configurable HTTP adapter for a host backend.
- `src/services/components/stock/` and `src/services/stock/` remain the stock browser and provider adapters. `server/polyHaven.js` and `api/poly-haven.js` serve Poly Haven search.

## Host integration

The full Base44 frontend, its authentication flow, and its backend are not present in this repository. They were not modified. The local editor saves one project and imported files in the browser's IndexedDB. It does not provide account management or cross-device storage.

To connect an existing host backend, pass a `services` object to `StudioApp`. The default is `localStudioServices`. `createHttpStudioServices({ baseUrl, request })` provides an HTTP client for the following host endpoints. The host supplies its own request function when needed.

- `GET /project` returns a version 1 project or 404.
- `PUT /project` saves the project JSON.
- `PUT /media/:id` stores a file and `GET /media/:id` returns its bytes.
- `POST /nova` receives `{ message, context, tools }` and returns `{ message, call }`. A call contains a registered tool `name` and optional `value`.

Endpoint paths are relative to `baseUrl`, which defaults to `/api/studio`. These host endpoints are not implemented here. Without an `askNova` service, NOVA uses the local command interpreter. The host owns authentication and account integration.

## Editing scope

The editor supports two visual tracks, two audio tracks, one text track, clip placement and trimming, split, remove, undo/redo, aspect ratios, local media, stock selection and timeline credits. It provides browser preview. Export, rendering, effects, transitions, collaborative editing, and project lists are not implemented.

## Stock media

Wikimedia Commons, Internet Archive, NASA, and Poly Haven are available. NASA rights require item review. Poly Haven assets open their source pages and remain separate from timeline media. Pixabay and Freesound support optional configuration. Search availability and licensing metadata depend on each provider.

## NOVA service

`server/novaService.js` implements a configurable Groq/Google generation service
that returns proposed editor actions. It accepts `GROQ_API_KEY` and
`GOOGLE_AI_API_KEY` in the server environment. Model defaults and generation
settings are in the module. Missing configuration returns `unavailable`.
The service is not exposed as a public endpoint. Live provider calls have not
been verified with real credentials. The editor retains its local commands.

The Poly Haven route runs in Vite development and is structured as a Vercel Node handler. A static preview does not serve that route. No deployment or Base44 connection is configured.


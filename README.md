# Galaxa Studio

Galaxa Studio uses two independent backends: Vercel for the media library and
Cloudflare Workers for AI generation. See the [dual-gateway guide](docs/DUAL_GATEWAY.md),
[Media API](docs/MEDIA_API.md), [AI API](docs/AI_API.md), and
[deployment guide](docs/DEPLOYMENT.md).

## Media backend

The Node handlers in `api/` expose health, unified search, provider search,
audio, 3D, and asset metadata. Shared adapters live in `src/services/stock/`
and `server/`. See [Media API](docs/MEDIA_API.md), [Providers](docs/PROVIDERS.md),
and [Base44 integration](BASE44_INTEGRATION.md).

Wikimedia Commons, NASA, Internet Archive, Poly Haven, Pixabay, and Freesound
are exposed through the Vercel API. Pixabay requires Upstash Redis in
production for its shared 24-hour cache and provider-wide rate accounting.
Freesound is disabled in production unless commercial use has been approved;
only the base `FREESOUND_API_KEY` is used.

### Vercel deployment after approval

1. In Vercel, select the GitHub repository and the
   `codex/galaxa-dual-backend-v2` branch for a preview deployment.
2. Select Vite, use `npm ci` for installation and `npm run build` for the build,
   with `dist` as the output directory. The package declares Node.js 22.
3. Before changing Worker media routing, verify `/api/health`,
   `/api/media/providers`, and `/api/media/search?q=forest` on the actual
   Vercel production URL.
4. Configure Upstash Redis and provider credentials as described in
   [deployment](docs/DEPLOYMENT.md).

No Vercel or Cloudflare deployment was performed. The production Vercel
hostname could not be resolved from this implementation environment, so the
Worker retains its legacy media routes as a temporary migration bridge.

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

The full Base44 frontend, its authentication flow, and its backend are not
present in this repository. The local editor saves one project and imported
files in IndexedDB. Base44 should call the AI Worker through a server-side
function; the Worker service secret must never be exposed to browser code.

To connect an existing host backend, pass a `services` object to `StudioApp`. The default is `localStudioServices`. `createHttpStudioServices({ baseUrl, request })` provides an HTTP client for the following host endpoints. The host supplies its own request function when needed.

- `GET /project` returns a version 1 project or 404.
- `PUT /project` saves the project JSON.
- `PUT /media/:id` stores a file and `GET /media/:id` returns its bytes.
- `POST /nova` receives `{ message, context, tools }` and returns `{ message, call }`. A call contains a registered tool `name` and optional `value`.

Endpoint paths are relative to `baseUrl`, which defaults to `/api/studio`. These host endpoints are not implemented here. Without an `askNova` service, NOVA uses the local command interpreter. The host owns authentication and account integration.

## Editing scope

The editor supports two visual tracks, two audio tracks, one text track, clip placement and trimming, split, remove, duplicate, ripple delete, undo/redo, aspect ratios, local media, stock selection and timeline credits. It provides browser preview and WebM capture support. Server-side rendering and collaborative editing remain outside this repository.

## Stock media

Wikimedia Commons, Internet Archive, NASA, Poly Haven, Pixabay, and Freesound
are available according to server configuration and licensing. NASA and
Pixabay items require review. Pixabay result URLs are previews only and are
not stored as permanent Galaxa assets. Freesound remains disabled for
commercial deployment until written approval is configured.

The Poly Haven route runs in Vite development and is structured as a Vercel Node handler. A static preview does not serve that route. No deployment or Base44 connection is configured.


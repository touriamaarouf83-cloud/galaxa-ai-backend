# Galaxa Studio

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

Wikimedia Commons, Internet Archive, NASA, and Poly Haven are available. NASA rights require item review. Poly Haven assets open their source pages and remain separate from timeline media. Pixabay and Freesound are not implemented. Search availability and licensing metadata depend on each provider.

The Poly Haven route runs in Vite development and is structured as a Vercel Node handler. A static preview does not serve that route. No deployment or Base44 connection is configured.


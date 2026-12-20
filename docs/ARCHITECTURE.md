# Architecture

`src/main.jsx` mounts `src/studio/StudioApp.jsx`. The editor uses `model.js`
for timeline state, `Preview.jsx` and `Timeline.jsx` for playback and editing,
and `services.js` for persistence. The default persistence is browser IndexedDB.
`NovaPanel.jsx` uses `tools.js` to turn proposed commands into timeline actions
that the user can review before applying.

The stock browser in `src/services/components/stock/` calls the media API
through `src/services/stock/index.js`. The Node entry points in `api/` delegate
to `server/mediaHandler.js` and `server/mediaEngine.js`. The engine coordinates
the Wikimedia, NASA, Archive and Poly Haven adapters. The same handlers run
through Vite middleware during development. Vite builds the editor into `dist`.

The full Base44 application and its account services are outside this repository.

# Cloudflare media API deployment

`wrangler.jsonc` points to `server/worker.js`, which serves the existing media
API only. It does not upload `dist` or deploy the Vite frontend. The Vercel
configuration remains available independently.

Deploy this project as a Cloudflare Worker, not as a Pages/Vite site. In
Cloudflare Workers Builds, set the repository root as the root directory, leave
the frontend build command empty, and set the deploy command to
`npm run worker:deploy`. Select the branch intended for the Worker deployment
(for production, `main`). This avoids asking Cloudflare to auto-configure the
Vite frontend as a Worker build. The deploy script explicitly selects
`wrangler.jsonc`, whose `main` entry points to `server/worker.js`.

Use Node.js 22 and `npm ci` for installation. The existing Vite `npm run build`
is for the frontend deployment on Vercel; it is not required to deploy this
Worker. `npm run worker:check` bundles the Worker without publishing it.
Wrangler is pinned as a project dependency in `package.json` and
`package-lock.json`.

After a deployment, check `/api/health`, `/api/media/providers`, and
`/api/media/search?q=moon` on the Worker URL. Optional Pixabay and Freesound
configuration uses the existing `PIXABAY_API_KEY` and `FREESOUND_API_KEY`
environment names. Without them the providers report `unavailable`.

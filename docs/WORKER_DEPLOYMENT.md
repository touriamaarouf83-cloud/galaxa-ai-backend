# Cloudflare media API deployment

`wrangler.jsonc` points to `server/worker.js`, which serves the existing media
API only. It does not upload `dist` or deploy the Vite frontend. The Vercel
configuration remains available independently.

Use Node.js 22, `npm ci` for installation, and `npm run build` for the existing
Vite build. `npm run worker:check` bundles the Worker without publishing it.
The Cloudflare build command may remain `npm run build` and its deploy command
may remain `npx wrangler deploy`. Wrangler is pinned in the lockfile and reads
the explicit entry point from the repository root.

After a deployment, check `/api/health`, `/api/media/providers`, and
`/api/media/search?q=moon` on the Worker URL. Optional Pixabay and Freesound
configuration uses the existing `PIXABAY_API_KEY` and `FREESOUND_API_KEY`
environment names. Without them the providers report `unavailable`.

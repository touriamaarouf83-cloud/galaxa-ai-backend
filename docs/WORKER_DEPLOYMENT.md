# Cloudflare Worker deployment

`wrangler.jsonc` points to `server/worker.js`. The Worker serves the AI API and
temporarily retains the legacy media API until Vercel media routing is
verified. It does not upload `dist` or deploy the Vite frontend.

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
Wrangler is pinned as a production dependency in `package.json` and
`package-lock.json`, so it is available even when the build environment omits
development dependencies.

If the deploy log reports that root-level `wrangler.jsonc` is missing, verify
the Cloudflare project's repository, selected branch/commit, and root directory.
The file is tracked at the repository root on `main`; do not create a second
configuration to compensate for a build using a different checkout or root.

The Worker requires the `AI_QUOTA` Durable Object binding and SQLite migration
in `wrangler.jsonc`. Add `GALAXA_API_SECRET`, actual provider credentials,
model variables, and exact allowed origins; see [deployment](DEPLOYMENT.md).
Check `/api/ai/health` and `/api/ai/providers` after deployment. Keep the
legacy media routes until Vercel production routes and migrated clients have
been verified.

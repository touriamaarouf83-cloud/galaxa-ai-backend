# Vercel deployment

Import `touriamaarouf83-cloud/galaxa-ai-backend` into Vercel with the repository
root as the project directory. Use the Vite preset, Node.js 22.x, install command
`npm ci`, build command `npm run build`, and output directory `dist`.
`vercel.json` records the preset and build settings. The Node functions live in
`api/`; the static Vite output is separate. The two rewrites send media requests
to `api/media.js`. Health and the legacy Poly Haven route have their own entries.

The repository also includes an explicit Wrangler Worker entry point in
`wrangler.jsonc`. It serves the AI API and temporarily retains legacy media
routes during the staged migration; it does not publish the Vite frontend.
The Cloudflare build log showed Vite building successfully, followed by Wrangler
trying to auto-configure Vite 5 as a Worker. The explicit entry point avoids
that automatic configuration. Vercel continues to use `vercel.json`.
Choose the Vercel project for this repository for deployment. The GitHub
integration can create a preview from the development branch. Verify JSON from
`/api/health`, `/api/media/providers`, and `/api/media/search?q=moon` on the
resulting deployment before promoting any release.

Pixabay and Freesound setup, shared Redis requirements, and licensing gates are
described in [deployment](DEPLOYMENT.md). Public providers do not require
credentials. Provider configuration status does not confirm live connectivity.

The local HTTP tests exercise the function and rewrite URL handling. They do
not replace a deployed Vercel routing check. The Vercel project must use Node 22
in its project settings as well as the version declared in `package.json`.

# Galaxa Studio

Galaxa Studio stock-media browser is a React and Vite prototype intended for embedding in an existing application. This repository does not contain the Base44 application, a full video editor, or FORGE.

## Local development

Use Node.js 22.

~~~sh
npm ci
npm run dev
npm test
npm run build
~~~

The demo keeps selected timeline media in memory. The embedding application owns persistence, editing, and project state.

## Integration

Import src/services/components/stock/StockMediaBrowser.jsx and its accompanying src/services/stock modules into the React application. Provide an onSelectMedia callback to add a selected item to the application's timeline. The component also emits the optional onLanguageChange callback. Set initialLanguage to en for English or leave it at ar for Arabic.

Drag events use the MIME type exported by dragDrop.js. Use readGalaxaStockDrop in the editor's drop handler. Generate credits from the actual timeline with buildYouTubeCredits. Poly Haven assets are displayed separately and cannot be dragged into the ordinary timeline.

The Poly Haven adapter needs the /api/poly-haven server route and server/polyHaven.js. Vite provides this route in development. A static Base44 frontend needs a hosted backend and an explicit integration with that backend. This repository has no connection to Base44.

## Sources

- Wikimedia Commons uses the MediaWiki API and returns available creator and license metadata.
- NASA uses the Images API. Item-specific rights still require review.
- Internet Archive uses search and item metadata. Availability and license metadata vary by item.
- Poly Haven uses its public API and a server-side application User-Agent. Its assets are CC0. Search results open their source pages until a 3D workflow exists.
- Pixabay and Freesound are not implemented in this revision. Their APIs require credentials and a server-side integration.

Relevant documentation

- https://www.mediawiki.org/wiki/API:Imageinfo
- https://images.nasa.gov/docs/images.nasa.gov_api_docs.pdf
- https://archive.org/developers/
- https://api.polyhaven.com/api-docs/swagger.json
- https://github.com/Poly-Haven/Public-API/blob/master/ToS.md
- https://pixabay.com/api/docs/
- https://freesound.org/docs/api/overview.html

## Deployment preparation

Vite builds the frontend with npm run build into dist. The api/poly-haven.js handler is intended for Vercel's Node.js runtime. Configure Node.js 22 when creating a future project, and verify the route with a preview deployment before connecting the frontend. A static preview alone does not serve the API route.

No Vercel project has been connected or deployed. Before production use, complete the credentialed providers, validate live provider behavior and item licensing, connect the editor and Base44, and configure the future deployment's environment variables for any required credentials. Never place provider credentials in browser code.

## Limitations

Arabic search uses a small local phrase dictionary and preserves unknown words. Search results depend on upstream availability and metadata. The demo timeline is not a multitrack editor and does not persist across reloads. The existing fallback catalog is empty.


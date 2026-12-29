# Media providers

| Provider | Coverage | Notes |
| --- | --- | --- |
| Wikimedia Commons | Images, video, audio | Reads file metadata and license URLs from MediaWiki Imageinfo. Search and file metadata can be incomplete. |
| NASA Images | Images, video | Uses search and asset manifests. Review each item's credits and restrictions. |
| Internet Archive | Images, video, audio | Uses search and item metadata. Files and license information vary by item. |
| Poly Haven | HDRIs, textures, models | Uses the public API with a Galaxa Studio User-Agent. Assets are CC0. The interface displays source attribution. |
| Pixabay | Images, video | Requires server-side API credentials and shared Redis in production. Search cache TTL is 24 hours; results are previews, not permanent asset imports. |
| Freesound | Audio, sound effects | Uses only the base application key. Production commercial use is disabled unless separately approved and enabled. |

CC0 and CC BY are recognized from license URLs. Other identified licenses remain marked for review. Public Domain marks and NASA items also require review. A CC BY result without a creator is marked for review. These fields do not replace checking the original item.

Sound-effects search currently adds the sound-effects terms to the audio query. It is a search preset, not a verified classification of every result. Poly Haven assets stay separate from timeline media.

Documentation: [MediaWiki Imageinfo](https://www.mediawiki.org/wiki/API:Imageinfo), [NASA API](https://images.nasa.gov/docs/images.nasa.gov_api_docs.pdf), [Internet Archive](https://archive.org/developers/), [Poly Haven API](https://api.polyhaven.com/api-docs/swagger.json), [Poly Haven terms](https://github.com/Poly-Haven/Public-API/blob/master/ToS.md), [Pixabay](https://pixabay.com/api/docs/), [Freesound](https://freesound.org/docs/api/overview.html).

Pixabay's API documentation requests source attribution in search displays.
Freesound's [API terms](https://freesound.org/docs/api/terms_of_use.html)
restrict free API access to non-commercial use and require credit to Freesound
and sound creators. See the Media API and deployment documentation for
production controls.
## Additional providers

| Provider | Coverage | Rights and configuration |
| --- | --- | --- |
| Pexels | Photos and videos | Requires `PEXELS_API_KEY` on the media server. Links to Pexels and credits creators. Review the Pexels license. |
| Openverse | Images and audio | Preserves item licenses and attribution. CC0 and CC BY are recognized; other licenses require review. |
| ambientCG | Materials, HDRIs, models and terrain | Uses the v3 API. Materials and terrain retain distinct kinds. Assets are CC0. |
| Sketchfab | Mesh search and previews | Preserves creator and license. Downloads are disabled because no OAuth download flow is configured. |
| Smithsonian | GLB models | The documented file-search endpoint contains Open Access files. Its results are labeled CC0. Other Smithsonian collections are outside this integration. |
| NASA 3D | Mesh resources | Searches the official NASA GitHub repository index. Item credits and restrictions require review. Separate from NASA Images. |

References
[Pexels API](https://www.pexels.com/api/documentation/),
[Pexels license](https://www.pexels.com/license/),
[Openverse API](https://api.openverse.org/v1/),
[ambientCG v3](https://docs.ambientcg.com/api/v3/),
[Sketchfab data API](https://sketchfab.com/developers/data-api/v3),
[Sketchfab downloads](https://sketchfab.com/developers/download-api),
[Smithsonian 3D API](https://3d-api.si.edu/api-docs/),
[Smithsonian Open Access](https://www.si.edu/openaccess/faq),
[NASA 3D resources](https://science.nasa.gov/3d-resources/),
[NASA repository](https://github.com/nasa/NASA-3D-Resources).

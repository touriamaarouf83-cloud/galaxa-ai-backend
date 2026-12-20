# Media providers

| Provider | Coverage | Notes |
| --- | --- | --- |
| Wikimedia Commons | Images, video, audio | Reads file metadata and license URLs from MediaWiki Imageinfo. Search and file metadata can be incomplete. |
| NASA Images | Images, video | Uses search and asset manifests. Review each item's credits and restrictions. |
| Internet Archive | Images, video, audio | Uses search and item metadata. Files and license information vary by item. |
| Poly Haven | HDRIs, textures, models | Uses the public API with a Galaxa Studio User-Agent. Assets are CC0. The interface displays source attribution. |
| Pixabay | Images, video | Optional `PIXABAY_API_KEY`. Images provide previews and source links. No audio API is implemented. |
| Freesound | Audio | Optional `FREESOUND_API_KEY`. Previews are available; original downloads require a separate user-authorized flow and are not implemented. |

CC0 and CC BY are recognized from license URLs. Other identified licenses remain marked for review. Public Domain marks and NASA items also require review. A CC BY result without a creator is marked for review. These fields do not replace checking the original item.

Sound-effects search currently adds the sound-effects terms to the audio query. It is a search preset, not a verified classification of every result. Poly Haven assets stay separate from timeline media.

Documentation: [MediaWiki Imageinfo](https://www.mediawiki.org/wiki/API:Imageinfo), [NASA API](https://images.nasa.gov/docs/images.nasa.gov_api_docs.pdf), [Internet Archive](https://archive.org/developers/), [Poly Haven API](https://api.polyhaven.com/api-docs/swagger.json), [Poly Haven terms](https://github.com/Poly-Haven/Public-API/blob/master/ToS.md), [Pixabay](https://pixabay.com/api/docs/), [Freesound](https://freesound.org/docs/api/overview.html).

Pixabay's API documentation requests source attribution in search displays.
Freesound's [API terms](https://freesound.org/docs/api/terms_of_use.html)
restrict free API access to non-commercial use and require credit to Freesound
and sound creators. Commercial API use requires a separate agreement. Pixabay
requires 24-hour request caching. Its adapter caches responses per instance for
24 hours, but Vercel instances do not share that cache. A shared cache remains
necessary to guarantee that interval across instances. Pixabay does not expose
an audio endpoint in the referenced documentation.

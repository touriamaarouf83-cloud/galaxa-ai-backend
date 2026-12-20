import { mediaResponse } from "./mediaHandler.js";
import { polyHavenResponse } from "./polyHaven.js";

// The Worker serves the media API only. Vite's dist directory is not bundled.
export default {
  async fetch(request) {
    const url = new URL(request.url);
    const result = url.pathname === "/api/poly-haven"
      ? await polyHavenResponse(request.method, request.url)
      : await mediaResponse(request.method, request.url, { signal: request.signal });
    return Response.json(result.body, { status: result.status });
  }
};

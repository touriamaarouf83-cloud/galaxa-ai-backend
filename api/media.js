import { handleMedia } from "../server/mediaHandler.js";
import { resolveMediaUrl } from "../server/mediaRouting.js";

export default function handler(req, res) {
  return handleMedia(req, res, { requestUrl: resolveMediaUrl(req.url) });
}

import { handlePolyHaven } from "../server/polyHaven.js";

export default function handler(req, res) {
  return handlePolyHaven(req, res);
}

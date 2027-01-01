import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { handlePolyHaven } from "./server/polyHaven.js";
import { handleMedia } from "./server/mediaHandler.js";

export default defineConfig({
  plugins: [
    react(),
    {
      name: "galaxa-poly-haven",
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const path = req.url?.split("?")[0];
          if (path === "/api/health" || path?.startsWith("/api/media/")) {
            void handleMedia(req, res);
          } else if (path === "/api/poly-haven") {
            void handlePolyHaven(req, res);
          } else {
            next();
          }
        });
      }
    }
  ],
  build: { target: "es2022" },
  worker: { format: "es" }
});

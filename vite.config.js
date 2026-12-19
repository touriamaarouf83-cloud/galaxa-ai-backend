import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { handlePolyHaven } from "./server/polyHaven.js";

export default defineConfig({
  plugins: [
    react(),
    {
      name: "galaxa-poly-haven",
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url?.split("?")[0] === "/api/poly-haven") {
            void handlePolyHaven(req, res);
          } else {
            next();
          }
        });
      }
    }
  ],
  build: { target: "es2022" }
});
